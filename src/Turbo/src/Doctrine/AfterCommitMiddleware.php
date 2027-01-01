<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\Turbo\Doctrine;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Driver;
use Doctrine\DBAL\Driver\Connection as DriverConnection;
use Doctrine\DBAL\Driver\Middleware;
use Doctrine\DBAL\Driver\Middleware\AbstractDriverMiddleware;

/**
 * Holds callbacks back until the transaction of a connection is committed.
 *
 * @internal
 */
final class AfterCommitMiddleware implements Middleware
{
    /**
     * @var list<\Closure(): void>
     */
    private array $callbacks = [];

    /**
     * @var array<string, int> the number of callbacks when each savepoint was created
     */
    private array $savepoints = [];

    /**
     * Runs the callback after the commit, or immediately if the connection has no transaction.
     *
     * @param \Closure(): void $callback
     */
    public static function run(Connection $connection, \Closure $callback): void
    {
        if ($connection->isTransactionActive()) {
            foreach ($connection->getConfiguration()->getMiddlewares() as $middleware) {
                if ($middleware instanceof self) {
                    $middleware->callbacks[] = $callback;

                    return;
                }
            }
        }

        $callback();
    }

    public function wrap(Driver $driver): Driver
    {
        return new class($driver, $this) extends AbstractDriverMiddleware {
            public function __construct(Driver $driver, private AfterCommitMiddleware $middleware)
            {
                parent::__construct($driver);
            }

            public function connect(#[\SensitiveParameter] array $params): DriverConnection
            {
                // The transaction of a closed connection is lost
                $this->middleware->takeCallbacks();

                $connection = parent::connect($params);

                // @phpstan-ignore function.impossibleType (removed in DBAL 4)
                return method_exists(Connection::class, 'getEventManager')
                    ? new AfterCommitDbal3Connection($connection, $this->middleware)
                    : new AfterCommitConnection($connection, $this->middleware);
            }
        };
    }

    /**
     * @return list<\Closure(): void>
     */
    public function takeCallbacks(): array
    {
        $callbacks = $this->callbacks;
        $this->callbacks = $this->savepoints = [];

        return $callbacks;
    }

    /**
     * @param list<\Closure(): void> $callbacks
     */
    public function runCallbacks(array $callbacks, DriverConnection $connection): void
    {
        if (!$callbacks) {
            return;
        }

        // DBAL only ends its transaction after this method, so the callbacks that use the connection need a real one
        $connection->beginTransaction();

        try {
            foreach ($callbacks as $callback) {
                $callback();
            }
        } catch (\Throwable $e) {
            $connection->rollBack();

            throw $e;
        }

        $connection->commit();
    }

    /**
     * Forgets the callbacks of a nested transaction that is rolled back.
     */
    public function trackSavepoint(string $sql): void
    {
        if (!preg_match('/^(SAVEPOINT|SAVE TRANSACTION|ROLLBACK TO SAVEPOINT|ROLLBACK TRANSACTION) (\S+)$/', $sql, $matches)) {
            return;
        }

        [, $statement, $savepoint] = $matches;

        if (str_starts_with($statement, 'SAVE')) {
            $this->savepoints[$savepoint] = \count($this->callbacks);
        } else {
            $this->callbacks = \array_slice($this->callbacks, 0, $this->savepoints[$savepoint] ?? null);
        }
    }
}
