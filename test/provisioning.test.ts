import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');

// Regression: Panel v2's CreateServer commits its own DB::transaction and only then asks
// Wings to create the server. Wrapping CreatesServers::create() in an outer DB::transaction
// turned that inner transaction into an uncommitted savepoint, so Wings could not see the
// server row and answered HTTP 500 (then Panel's cleanup DeleteServer got 404 from Wings).
test('ServerProvisioner calls Panel CreatesServers::create outside any DB::transaction', () => {
    const provisioner = read('src/Services/ServerProvisioner.php');

    assert.ok(
        !provisioner.includes('DB::transaction('),
        'ServerProvisioner must not wrap creates->create() in DB::transaction',
    );
    assert.ok(
        provisioner.includes('DB::transactionLevel() !== 0'),
        'provisioning must assert that no database transaction is open',
    );
    assert.ok(
        provisioner.includes('$this->creates->create('),
        'CreatesServers::create must be called',
    );
    assert.ok(
        !provisioner.includes('lockForUpdate'),
        'row locks are meaningless without a transaction and must be gone',
    );
    assert.ok(
        provisioner.includes('Pterodactyl\\Contracts\\Servers\\CreatesServers'),
        'creation must go through the official Panel contract',
    );
});

test('ServerProvisioner serialises creations with Cache::lock and saves the tracking row afterwards', () => {
    const provisioner = read('src/Services/ServerProvisioner.php');

    assert.match(provisioner, /public const string LOCK_KEY = 'self-serve:provision';/);
    assert.match(
        provisioner,
        /Cache::lock\(self::LOCK_KEY, self::LOCK_SECONDS\)\s*->block\(self::LOCK_WAIT_SECONDS,/,
        'creations must run inside Cache::lock(...)->block(...)',
    );

    const lockAt = provisioner.indexOf('Cache::lock(self::LOCK_KEY, self::LOCK_SECONDS)');
    const limitAt = provisioner.indexOf('$this->limits->exceededReasons(');
    const nodeAt = provisioner.indexOf('$this->nodes->best(');
    const allocationAt = provisioner.indexOf('$this->nodes->nextAllocation(');
    const createAt = provisioner.indexOf('$this->creates->create(');
    const trackAt = provisioner.indexOf('SelfServeServer::query()->create(');

    assert.ok(lockAt > 0, 'Cache::lock is required');
    assert.ok(limitAt > 0, 'limit check is required');
    assert.ok(nodeAt > 0, 'node selection is required');
    assert.ok(allocationAt > 0, 'allocation selection is required');
    assert.ok(createAt > 0, 'CreatesServers::create is required');
    assert.ok(trackAt > 0, 'tracking row insert is required');
    assert.ok(lockAt < limitAt, 'the limit check must run inside the lock');
    assert.ok(limitAt < nodeAt, 'limits are checked before choosing a node');
    assert.ok(nodeAt < allocationAt, 'the node is chosen before the allocation');
    assert.ok(allocationAt < createAt, 'the allocation is chosen before CreateServer');
    assert.ok(createAt < trackAt, 'the tracking row is saved only after the server exists');

    // A tracking-row failure is logged instead of failing a server that already exists.
    assert.ok(provisioner.includes('catch (Throwable $throwable)'), 'tracking row save must be guarded');
    assert.ok(provisioner.includes('Log::warning('), 'failures must leave a warning log');
    assert.ok(provisioner.includes('LockTimeoutException'), 'lock wait timeouts must become a SelfServeException');
});

test('ServerRemover does not call DeletesServers::delete inside DB::transaction either', () => {
    const remover = read('src/Services/ServerRemover.php');

    assert.ok(
        !remover.includes('DB::transaction('),
        'ServerRemover must not wrap deletes->delete() in DB::transaction',
    );
    assert.ok(remover.includes('$this->deletes->delete($server);'), 'DeletesServers::delete must be called');
    assert.ok(!remover.includes('lockForUpdate'), 'row locks are meaningless without a transaction and must be gone');
    assert.ok(remover.includes("LOCK_KEY_PREFIX = 'self-serve:delete:'"));
    assert.match(
        remover,
        /Cache::lock\(self::LOCK_KEY_PREFIX\.\$serverUuid, self::LOCK_SECONDS\)\s*->block\(/,
        'deletes of one server must be serialised with a cache lock',
    );
});
