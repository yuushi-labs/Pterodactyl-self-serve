<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use YuushiLabs\SelfServe\Models\SelfServeNode;

/**
 * /api/admin/extensions/self-serve/nodes
 *
 *   GET /nodes              every node with free memory, free disk, free ports and its
 *                           self-serve placement enabled flag
 *   PUT /nodes/{node:uuid}  body { "enabled": true|false }
 */
final class NodeController extends AdminController
{
    public function index(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $enabledIds = SelfServeNode::query()
            ->where('enabled', true)
            ->pluck('node_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all();

        $nodes = Node::query()->orderBy('name')->get()->map(function (Node $node) use ($enabledIds): array {
            $used = Server::query()
                ->where('node_id', $node->id)
                ->selectRaw('COALESCE(SUM(memory), 0) AS memory_total')
                ->selectRaw('COALESCE(SUM(disk), 0) AS disk_total')
                ->toBase()
                ->first();
            $usedMemory = (int) ($used->memory_total ?? 0);
            $usedDisk = (int) ($used->disk_total ?? 0);

            $memoryCapacity = (int) floor($node->memory * (1 + ($node->memory_overallocate / 100)));
            $diskCapacity = (int) floor($node->disk * (1 + ($node->disk_overallocate / 100)));

            $counts = Allocation::query()
                ->where('node_id', $node->id)
                ->selectRaw('COUNT(*) AS total_count')
                ->selectRaw('SUM(CASE WHEN server_id IS NULL THEN 1 ELSE 0 END) AS free_count')
                ->toBase()
                ->first();
            $totalAllocations = (int) ($counts->total_count ?? 0);
            $freeAllocations = (int) ($counts->free_count ?? 0);

            return [
                'id' => $node->id,
                // Panel v2 binds Node route parameters by uuid (Pterodactyl\Models\Model
                // has RouteKey('uuid')), so the screen sends this to PUT /nodes/{node:uuid}.
                'uuid' => $node->uuid,
                'name' => $node->name,
                'fqdn' => $node->fqdn,
                'public' => (bool) $node->public,
                'maintenance' => (bool) $node->maintenance_mode,
                'memory' => $node->memory,
                'disk' => $node->disk,
                'memory_overallocate' => $node->memory_overallocate,
                'disk_overallocate' => $node->disk_overallocate,
                'capacity_memory' => $memoryCapacity,
                'capacity_disk' => $diskCapacity,
                'used_memory' => $usedMemory,
                'used_disk' => $usedDisk,
                'free_memory' => max(0, $memoryCapacity - $usedMemory),
                'free_disk' => max(0, $diskCapacity - $usedDisk),
                'total_allocations' => $totalAllocations,
                'free_allocations' => $freeAllocations,
                'enabled' => in_array($node->id, $enabledIds, true),
            ];
        })->values()->all();

        return new JsonResponse(['nodes' => $nodes]);
    }

    public function update(Request $request, Node $node): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
        ]);
        $enabled = (bool) $validated['enabled'];

        SelfServeNode::query()->updateOrCreate(['node_id' => $node->id], ['enabled' => $enabled]);

        return new JsonResponse(['node_id' => $node->id, 'enabled' => $enabled]);
    }
}
