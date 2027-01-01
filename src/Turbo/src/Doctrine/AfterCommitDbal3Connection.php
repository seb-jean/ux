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
final class AfterCommitDbal3Connection extends AbstractConnectionMiddleware
{
    public function __construct(Connection $connection, private AfterCommitMiddleware $middleware)
    {
        parent::__construct($connection);
    }

    public function exec(string $sql): int
    {
        $this->middleware->trackSavepoint($sql);

        return parent::exec($sql);
    }

    /**
     * @return bool
     */
    public function commit()
    {
        $callbacks = $this->middleware->takeCallbacks();

        if (false === $result = parent::commit()) {
            return false;
        }

        $this->middleware->runCallbacks($callbacks, $this);

        return $result;
    }

    /**
     * @return bool
     */
    public function rollBack()
    {
        $this->middleware->takeCallbacks();

        return parent::rollBack();
    }
}
