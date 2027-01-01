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

use Doctrine\DBAL\Driver\Connection;
use Doctrine\DBAL\Driver\Middleware\AbstractConnectionMiddleware;

/**
 * @internal
 */
final class AfterCommitConnection extends AbstractConnectionMiddleware
{
    public function __construct(Connection $connection, private AfterCommitMiddleware $middleware)
    {
        parent::__construct($connection);
    }

    public function exec(string $sql): int|string
    {
        $this->middleware->trackSavepoint($sql);

        return parent::exec($sql);
    }

    public function commit(): void
    {
        $callbacks = $this->middleware->takeCallbacks();
        parent::commit();
        $this->middleware->runCallbacks($callbacks, $this);
    }

    public function rollBack(): void
    {
        $this->middleware->takeCallbacks();
        parent::rollBack();
    }
}
