<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\LiveComponent\Tests\Fixtures\Component;

use Symfony\Component\Uid\Uuid;
use Symfony\UX\LiveComponent\Attribute\AsLiveComponent;
use Symfony\UX\LiveComponent\Attribute\LiveProp;
use Symfony\UX\LiveComponent\DefaultActionTrait;
use Symfony\UX\LiveComponent\Tests\Fixtures\Entity\UuidIdEntity;

#[AsLiveComponent('component_with_url_bound_objects')]
final class ComponentWithUrlBoundObjects
{
    use DefaultActionTrait;

    #[LiveProp(writable: true, url: true, format: 'Y-m-d')]
    public ?\DateTimeImmutable $date = null;

    #[LiveProp(writable: true, url: true)]
    public ?Uuid $uid = null;

    #[LiveProp(writable: true, url: true)]
    public ?UuidIdEntity $entity = null;
}
