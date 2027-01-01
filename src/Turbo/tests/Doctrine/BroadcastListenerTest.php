<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\Turbo\Tests\Doctrine;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManager;
use Doctrine\ORM\Events;
use PHPUnit\Framework\TestCase;
use Symfony\UX\Turbo\Broadcaster\BroadcasterInterface;
use Symfony\UX\Turbo\Doctrine\BroadcastListener;
use Symfony\UX\Turbo\Tests\Fixtures\CollectingBroadcaster;
use Symfony\UX\Turbo\Tests\Fixtures\Entity\Membership;
use Symfony\UX\Turbo\Tests\Fixtures\Entity\Player;
use Symfony\UX\Turbo\Tests\Fixtures\Entity\Team;
use Symfony\UX\Turbo\Tests\Fixtures\EntityManagerFactory;

class BroadcastListenerTest extends TestCase
{
    public function testBroadcastACreatedEntityWhoseIdentifierIsMadeOfAssociations(): void
    {
        $entityManager = EntityManagerFactory::create();
        $broadcaster = $this->listenTo($entityManager);

        $entityManager->persist($player = new Player(1));
        $entityManager->persist($team = new Team(2));
        $entityManager->persist(new Membership($player, $team));
        $entityManager->flush();

        $this->assertSame([['create', ['id' => ['player' => '1', 'team' => '2']]]], $broadcaster->broadcasts);
    }

    public function testBroadcastAnUpdatedEntityWhoseIdentifierIsMadeOfAssociations(): void
    {
        $entityManager = EntityManagerFactory::create();

        $entityManager->persist($player = new Player(1));
        $entityManager->persist($team = new Team(2));
        $entityManager->persist(new Membership($player, $team));
        $entityManager->flush();
        $entityManager->clear();

        // Reloading makes the identifier associations lazy, a state the create path never reaches.
        $membership = $entityManager->find(Membership::class, ['player' => 1, 'team' => 2]);
        $this->assertNotNull($membership);

        $broadcaster = $this->listenTo($entityManager);

        $membership->role = 'captain';
        $entityManager->flush();

        $this->assertSame([['update', ['id' => ['player' => '1', 'team' => '2']]]], $broadcaster->broadcasts);
    }

    public function testResetForgetsTheEntitiesOfAFailedFlush(): void
    {
        $broadcaster = new CollectingBroadcaster();
        $listener = new BroadcastListener($broadcaster);

        $entityManager = EntityManagerFactory::create();
        $entityManager->persist($player = new Player(1));
        $entityManager->persist($team = new Team(2));
        $entityManager->flush();
        $entityManager->getConnection()->insert('Membership', ['player_id' => 1, 'team_id' => 2, 'role' => 'member']);

        $entityManager->getEventManager()->addEventListener([Events::onFlush, Events::postFlush], $listener);
        $entityManager->persist(new Membership($player, $team));

        try {
            $entityManager->flush();
            $this->fail('The flush should have failed.');
        } catch (\Exception $e) {
            // postFlush is not dispatched, so the membership is still collected
            $this->assertInstanceOf(UniqueConstraintViolationException::class, $e);
        }

        // what the "services_resetter" does between two requests of a long-running process
        $listener->reset();

        $entityManager = EntityManagerFactory::create();
        $entityManager->getEventManager()->addEventListener([Events::onFlush, Events::postFlush], $listener);
        $entityManager->persist($player = new Player(3));
        $entityManager->persist($team = new Team(4));
        $entityManager->persist(new Membership($player, $team));
        $entityManager->flush();

        $this->assertSame([['create', ['id' => ['player' => '3', 'team' => '4']]]], $broadcaster->broadcasts);
    }

    public function testBroadcastOnceTheTransactionIsCommitted(): void
    {
        $entityManager = EntityManagerFactory::create();
        $broadcaster = $this->listenTo($entityManager);

        $entityManager->beginTransaction();
        $this->flushMembership($entityManager, 1, 2);
        $this->assertSame([], $broadcaster->broadcasts);

        $entityManager->commit();
        $this->assertSame([['create', ['id' => ['player' => '1', 'team' => '2']]]], $broadcaster->broadcasts);

        $entityManager->wrapInTransaction(static function (): void {});
        $this->assertCount(1, $broadcaster->broadcasts);
    }

    public function testDoNotBroadcastTheChangesOfARolledBackTransaction(): void
    {
        $entityManager = EntityManagerFactory::create();
        $broadcaster = $this->listenTo($entityManager);

        $entityManager->beginTransaction();
        $this->flushMembership($entityManager, 1, 2);
        $entityManager->rollback();
        $entityManager->clear();

        $entityManager->wrapInTransaction(fn () => $this->flushMembership($entityManager, 3, 4));

        $this->assertSame([['create', ['id' => ['player' => '3', 'team' => '4']]]], $broadcaster->broadcasts);
    }

    public function testDoNotBroadcastTheChangesOfARolledBackNestedTransaction(): void
    {
        $entityManager = EntityManagerFactory::create();
        $broadcaster = $this->listenTo($entityManager);

        // @phpstan-ignore function.impossibleType (DBAL 4 always nests transactions with savepoints)
        if (method_exists(Connection::class, 'getEventManager')) {
            $entityManager->getConnection()->setNestTransactionsWithSavepoints(true);
        }

        $entityManager->beginTransaction();
        $entityManager->wrapInTransaction(fn () => $this->flushMembership($entityManager, 1, 2));
        $entityManager->beginTransaction();
        $this->flushMembership($entityManager, 3, 4);
        $entityManager->rollback();
        $entityManager->clear();
        $this->flushMembership($entityManager, 5, 6);
        $entityManager->commit();

        $this->assertSame([
            ['create', ['id' => ['player' => '1', 'team' => '2']]],
            ['create', ['id' => ['player' => '5', 'team' => '6']]],
        ], $broadcaster->broadcasts);
    }

    public function testDoNotBroadcastTheChangesOfALostConnection(): void
    {
        $entityManager = EntityManagerFactory::create();
        $broadcaster = $this->listenTo($entityManager);

        $entityManager->beginTransaction();
        $this->flushMembership($entityManager, 1, 2);
        $entityManager->getConnection()->close();

        $entityManager->wrapInTransaction(static function (): void {});

        $this->assertSame([], $broadcaster->broadcasts);
    }

    public function testBroadcasterCanUseTheConnectionOfTheCommittedTransaction(): void
    {
        $entityManager = EntityManagerFactory::create();
        $connection = $entityManager->getConnection();
        $this->assertInstanceOf(\PDO::class, $pdo = $connection->getNativeConnection());
        $broadcaster = $this->createMock(BroadcasterInterface::class);
        $this->listenTo($entityManager, $broadcaster);

        $broadcaster->expects($this->once())->method('broadcast')->willReturnCallback(function () use ($connection, $pdo): void {
            $this->assertSame($connection->isTransactionActive(), $pdo->inTransaction());

            $connection->transactional(static fn () => $connection->insert('Player', ['id' => 3]));
        });

        $entityManager->wrapInTransaction(fn () => $this->flushMembership($entityManager, 1, 2));

        $this->assertFalse($connection->isTransactionActive());
        $this->assertFalse($pdo->inTransaction());
        $this->assertSame([1, 3], $connection->fetchFirstColumn('SELECT id FROM Player ORDER BY id'));
    }

    public function testFailingBroadcasterDoesNotRollTheTransactionBack(): void
    {
        $entityManager = EntityManagerFactory::create();
        $connection = $entityManager->getConnection();
        $this->assertInstanceOf(\PDO::class, $pdo = $connection->getNativeConnection());
        $broadcaster = $this->createStub(BroadcasterInterface::class);
        $broadcaster->method('broadcast')->willThrowException(new \RuntimeException('The hub is down.'));
        $this->listenTo($entityManager, $broadcaster);

        try {
            $entityManager->wrapInTransaction(fn () => $this->flushMembership($entityManager, 1, 2));
            $this->fail('The broadcaster should have failed.');
        } catch (\RuntimeException $e) {
            $this->assertSame('The hub is down.', $e->getMessage());
        }

        $this->assertFalse($connection->isTransactionActive());
        $this->assertFalse($pdo->inTransaction());
        $this->assertSame(1, $connection->fetchOne('SELECT COUNT(*) FROM Membership'));
    }

    /**
     * @template T of BroadcasterInterface
     *
     * @param T $broadcaster
     *
     * @return T
     */
    private function listenTo(EntityManager $entityManager, BroadcasterInterface $broadcaster = new CollectingBroadcaster()): BroadcasterInterface
    {
        $entityManager->getEventManager()->addEventListener(
            [Events::onFlush, Events::postFlush],
            new BroadcastListener($broadcaster),
        );

        return $broadcaster;
    }

    private function flushMembership(EntityManager $entityManager, int $playerId, int $teamId): void
    {
        $entityManager->persist($player = new Player($playerId));
        $entityManager->persist($team = new Team($teamId));
        $entityManager->persist(new Membership($player, $team));
        $entityManager->flush();
    }
}
