<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use YuushiLabs\SelfServe\Models\SelfServeNode;
use YuushiLabs\SelfServe\Models\SelfServePlan;

/**
 * Picks where a new self-serve server goes: only nodes explicitly enabled in
 * `self_serve_nodes` are considered, maintenance nodes and nodes that do not accept
 * the egg are skipped, and the remaining candidates are ranked by how much memory
 * and how many free ports remain after placing the plan.
 *
 * Ordering (highest first):
 *   1. memory headroom ratio after placement ((capacity - used - plan) / capacity)
 *   2. number of unassigned allocations (free ports)
 *   3. free disk after placement
 *   4. node id (stable tie-breaker)
 */
final class NodeSelector
{
    /**
     * @return list<array{node: Node, memory_capacity: int, disk_capacity: int, free_memory: int, free_disk: int, free_memory_after: int, free_disk_after: int, free_ports: int, memory_headroom: float}>
     */
    public function candidates(SelfServePlan $plan, Egg $egg): array
    {
        $nodeIds = SelfServeNode::query()
            ->where('enabled', true)
            ->orderBy('node_id')
            ->pluck('node_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all();

        if ($nodeIds === []) {
            return [];
        }

        $egg->loadMissing('tags');
        $nodes = Node::query()->whereIn('id', $nodeIds)->with('eggTags')->orderBy('id')->get();

        $candidates = [];
        foreach ($nodes as $node) {
            if ($node->maintenance_mode) {
                continue;
            }

            if (! $node->acceptsEgg($egg)) {
                continue;
            }

            $memoryCapacity = (int) floor($node->memory * (1 + ($node->memory_overallocate / 100)));
            $diskCapacity = (int) floor($node->disk * (1 + ($node->disk_overallocate / 100)));

            $used = Server::query()
                ->where('node_id', $node->id)
                ->selectRaw('COALESCE(SUM(memory), 0) AS memory_total')
                ->selectRaw('COALESCE(SUM(disk), 0) AS disk_total')
                ->toBase()
                ->first();
            $usedMemory = (int) ($used->memory_total ?? 0);
            $usedDisk = (int) ($used->disk_total ?? 0);

            $freeMemory = $memoryCapacity - $usedMemory;
            $freeDisk = $diskCapacity - $usedDisk;
            if ($freeMemory < $plan->memory || $freeDisk < $plan->disk) {
                continue;
            }

            $freePorts = Allocation::query()
                ->where('node_id', $node->id)
                ->whereNull('server_id')
                ->count();
            if ($freePorts < 1) {
                continue;
            }

            $freeMemoryAfter = $freeMemory - $plan->memory;
            $candidates[] = [
                'node' => $node,
                'memory_capacity' => $memoryCapacity,
                'disk_capacity' => $diskCapacity,
                'free_memory' => $freeMemory,
                'free_disk' => $freeDisk,
                'free_memory_after' => $freeMemoryAfter,
                'free_disk_after' => $freeDisk - $plan->disk,
                'free_ports' => $freePorts,
                'memory_headroom' => $memoryCapacity > 0 ? $freeMemoryAfter / $memoryCapacity : 0.0,
            ];
        }

        usort($candidates, static function (array $a, array $b): int {
            return ($b['memory_headroom'] <=> $a['memory_headroom'])
                ?: ($b['free_ports'] <=> $a['free_ports'])
                ?: ($b['free_disk_after'] <=> $a['free_disk_after'])
                ?: ($a['node']->id <=> $b['node']->id);
        });

        return $candidates;
    }

    /**
     * @return array{node: Node, memory_capacity: int, disk_capacity: int, free_memory: int, free_disk: int, free_memory_after: int, free_disk_after: int, free_ports: int, memory_headroom: float}|null
     */
    public function best(SelfServePlan $plan, Egg $egg): ?array
    {
        return $this->candidates($plan, $egg)[0] ?? null;
    }

    public function nextAllocation(Node $node, bool $lock = false): ?Allocation
    {
        $query = Allocation::query()
            ->where('node_id', $node->id)
            ->whereNull('server_id')
            ->orderBy('port')
            ->orderBy('id');

        if ($lock) {
            $query->lockForUpdate();
        }

        $allocation = $query->first();

        return $allocation instanceof Allocation ? $allocation : null;
    }
}
