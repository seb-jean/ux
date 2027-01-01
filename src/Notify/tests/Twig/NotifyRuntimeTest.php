<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\Notify\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\UX\Notify\Tests\Kernel\TwigAppKernel;
use Symfony\UX\Notify\Twig\NotifyRuntime;
use Symfony\UX\StimulusBundle\Helper\StimulusHelper;

/**
 * @author Mathias Arlaud <mathias.arlaud@gmail.com>
 *
 * @internal
 */
class NotifyRuntimeTest extends TestCase
{
    #[DataProvider('streamNotificationsDataProvider')]
    public function testStreamNotifications(array $params, string $expected): void
    {
        $rendered = $this->createRuntime()->renderStreamNotifications(...$params);

        $this->assertSame($expected, $rendered);
    }

    public static function streamNotificationsDataProvider(): iterable
    {
        $publicUrl = 'http://localhost:9090/.well-known/mercure';

        yield [
            [['/topic/1', '/topic/2']],
            '<div '.
                'data-controller="symfony--ux-notify--notify" '.
                'data-symfony--ux-notify--notify-topics-value="[&quot;\/topic\/1&quot;,&quot;\/topic\/2&quot;]" '.
                'data-symfony--ux-notify--notify-hub-value="'.$publicUrl.'"'.
            '></div>',
        ];

        yield [
            ['/topic/1'],
            '<div '.
                'data-controller="symfony--ux-notify--notify" '.
                'data-symfony--ux-notify--notify-topics-value="[&quot;\/topic\/1&quot;]" '.
                'data-symfony--ux-notify--notify-hub-value="'.$publicUrl.'"'.
            '></div>',
        ];

        yield [
            [],
            '<div '.
                'data-controller="symfony--ux-notify--notify" '.
                'data-symfony--ux-notify--notify-topics-value="[&quot;https:\/\/symfony.com\/notifier&quot;]" '.
                'data-symfony--ux-notify--notify-hub-value="'.$publicUrl.'"'.
            '></div>',
        ];
    }

    public function testStreamNotificationsFromProtocolV1Hub(): void
    {
        if (!TwigAppKernel::supportsProtocolVersion()) {
            self::markTestSkipped('A hub speaking the Mercure protocol 1.0 requires symfony/mercure-bundle 0.5 or higher.');
        }

        $rendered = $this->createRuntime('mercure.hub.v1')->renderStreamNotifications('/topic/1');

        $this->assertSame(
            '<div '.
                'data-controller="symfony--ux-notify--notify" '.
                'data-symfony--ux-notify--notify-topics-value="[&quot;\/topic\/1&quot;]" '.
                'data-symfony--ux-notify--notify-hub-value="http://localhost:9090/.well-known/mercure" '.
                'data-symfony--ux-notify--notify-protocol-version-value="1.0"'.
            '></div>',
            $rendered,
        );
    }

    public function testStreamPrivateNotifications(): void
    {
        $request = Request::create('http://localhost/');

        $rendered = $this->createRuntime(request: $request)->renderStreamNotifications(['/topic/1', '/topic/2'], ['private' => true]);

        $this->assertSame(
            '<div '.
                'data-controller="symfony--ux-notify--notify" '.
                'data-symfony--ux-notify--notify-topics-value="[&quot;\/topic\/1&quot;,&quot;\/topic\/2&quot;]" '.
                'data-symfony--ux-notify--notify-hub-value="http://localhost:9090/.well-known/mercure" '.
                'data-symfony--ux-notify--notify-with-credentials-value="true"'.
            '></div>',
            $rendered,
        );
        $this->assertSame(['/topic/1', '/topic/2'], $this->getAuthorizationClaims($request, 'default')['mercure']['subscribe']);
    }

    public function testStreamPrivateNotificationsFromProtocolV1Hub(): void
    {
        if (!TwigAppKernel::supportsProtocolVersion()) {
            self::markTestSkipped('A hub speaking the Mercure protocol 1.0 requires symfony/mercure-bundle 0.5 or higher.');
        }

        $request = Request::create('http://localhost/');

        $rendered = $this->createRuntime('mercure.hub.v1', $request)->renderStreamNotifications('/topic/1', ['private' => true]);

        $this->assertStringContainsString('data-symfony--ux-notify--notify-protocol-version-value="1.0"', $rendered);
        $this->assertStringContainsString('data-symfony--ux-notify--notify-with-credentials-value="true"', $rendered);
        $this->assertStringContainsString('"/topic/1"', json_encode($this->getAuthorizationClaims($request, 'v1'), \JSON_UNESCAPED_SLASHES));
    }

    public function testStreamPublicNotificationsDoesNotSetTheAuthorizationCookie(): void
    {
        $request = Request::create('http://localhost/');

        $rendered = $this->createRuntime(request: $request)->renderStreamNotifications('/topic/1', ['private' => false]);

        $this->assertStringNotContainsString('with-credentials', $rendered);
        $this->assertFalse($request->attributes->has('_mercure_authorization_cookies'));
    }

    public function testStreamPrivateNotificationsFromUnknownHub(): void
    {
        $hub = new MockHub('http://localhost:9090/.well-known/mercure', new StaticTokenProvider('token'), static fn () => 'id');
        $runtime = new NotifyRuntime($hub, new StimulusHelper(null));

        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('The "private" option of stream_notifications() requires the "notify.mercure_hub" option to be a hub of the "mercure.hubs" configuration.');

        $runtime->renderStreamNotifications('/topic/1', ['private' => true]);
    }

    private function createRuntime(string $mercureHub = 'mercure.hub.default', ?Request $request = null): NotifyRuntime
    {
        $kernel = new TwigAppKernel('test', true, $mercureHub);
        $kernel->boot();

        $container = $kernel->getContainer();
        if (null !== $request) {
            $container->get('test.service_container')->get('request_stack')->push($request);
        }

        $runtime = $container->get('test.notify.twig_runtime');
        \assert($runtime instanceof NotifyRuntime);

        return $runtime;
    }

    private function getAuthorizationClaims(Request $request, string $hubName): array
    {
        $cookie = $request->attributes->get('_mercure_authorization_cookies', [])[$hubName] ?? null;
        $this->assertInstanceOf(Cookie::class, $cookie);

        return json_decode(base64_decode(strtr(explode('.', $cookie->getValue())[1], '-_', '+/')), true, flags: \JSON_THROW_ON_ERROR);
    }
}
