/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { Application, Controller } from '@hotwired/stimulus';
import { getByTestId, waitFor } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearDOM, mountDOM } from '../../../../../test/stimulus-helpers';
import NotifyController from '../../src/controller';

// Controller used to check the actual controller was properly booted
class CheckController extends Controller {
    connect() {
        this.element.addEventListener('notify:connect', () => {
            this.element.classList.add('connected');
        });
    }
    disconnect() {
        this.element.classList.remove('connected');
    }
}

const startStimulus = (): Application => {
    const application = Application.start();

    application.register('check', CheckController);
    application.register('notify', NotifyController);

    return application;
};

describe('NotifyController', () => {
    let application: Application;

    afterEach(() => {
        clearDOM();
        application.stop();
        vi.clearAllMocks();
        vi.unstubAllGlobals();
    });

    const addEventListenerMock = vi.fn();
    const removeEventListenerMock = vi.fn();
    const closeMock = vi.fn();

    global.EventSource = vi.fn(function () {
        this.addEventListener = addEventListenerMock;
        this.removeEventListener = removeEventListenerMock;
        this.close = closeMock;
    });

    const notificationMock = vi.fn();
    global.Notification = Object.assign(notificationMock, { permission: 'granted' });

    const refuseNotificationConstructor = () =>
        notificationMock.mockImplementationOnce(function () {
            throw new TypeError("Failed to construct 'Notification': Illegal constructor.");
        });

    const showNotificationMock = vi.fn();
    const mockServiceWorker = (registration: object | undefined) =>
        vi.stubGlobal('navigator', {
            serviceWorker: {
                getRegistration: () => Promise.resolve(registration),
                ready: registration ? Promise.resolve(registration) : new Promise(() => {}),
            },
        });

    const receiveMessage = async (data: object) => {
        const container = mountNotify();

        application = startStimulus();

        await waitFor(() => expect(getByTestId(container, 'notify')).toHaveClass('connected'));

        addEventListenerMock.mock.calls[0][1]({ data: JSON.stringify(data) });
    };

    const mountNotify = (extraAttributes = '') =>
        mountDOM(`
            <div
                data-testid="notify"
                data-controller="check notify"
                data-notify-topics-value="&#x5B;&quot;https&#x3A;&#x5C;&#x2F;&#x5C;&#x2F;symfony.com&#x5C;&#x2F;notifier&quot;&#x5D;"
                data-notify-hub-value="http&#x3A;&#x2F;&#x2F;localhost&#x3A;9090&#x2F;.well-known&#x2F;mercure"
                ${extraAttributes}
            ></div>
        `);

    it('create and destroy event sources', async () => {
        const container = mountNotify();

        expect(getByTestId(container, 'notify')).not.toHaveClass('connected');

        application = startStimulus();

        await waitFor(() => expect(getByTestId(container, 'notify')).toHaveClass('connected'));

        const u = new URL('http://localhost:9090/.well-known/mercure');
        u.searchParams.append('topic', 'https://symfony.com/notifier');

        expect(global.EventSource).toBeCalledTimes(1);
        expect(global.EventSource).toBeCalledWith(u);
        expect(addEventListenerMock).toBeCalledTimes(1);

        clearDOM();

        await waitFor(() => expect(getByTestId(container, 'notify')).not.toHaveClass('connected'));

        expect(removeEventListenerMock).toBeCalledTimes(1);
        expect(closeMock).toBeCalledTimes(1);
    });

    it('subscribes with the "match" query parameter on a Mercure protocol 1.0 hub', async () => {
        const container = mountNotify('data-notify-protocol-version-value="1.0"');

        application = startStimulus();

        await waitFor(() => expect(getByTestId(container, 'notify')).toHaveClass('connected'));

        const u = new URL('http://localhost:9090/.well-known/mercure');
        u.searchParams.append('match', 'https://symfony.com/notifier');

        expect(global.EventSource).toBeCalledTimes(1);
        expect(global.EventSource).toBeCalledWith(u);
    });

    it('shows a notification', async () => {
        mockServiceWorker({ showNotification: showNotificationMock });

        await receiveMessage({ summary: 'New message', content: { body: 'Hello' } });

        await waitFor(() => expect(notificationMock).toBeCalledWith('New message', { body: 'Hello' }));
        expect(showNotificationMock).not.toBeCalled();
    });

    it('shows a notification with the service worker when the browser refuses the constructor', async () => {
        mockServiceWorker({ showNotification: showNotificationMock });
        refuseNotificationConstructor();

        await receiveMessage({ summary: 'New message', content: { body: 'Hello' } });

        await waitFor(() => expect(showNotificationMock).toBeCalledWith('New message', { body: 'Hello' }));
    });

    it.each([
        ['is not registered', () => mockServiceWorker(undefined)],
        ['is not supported', () => vi.stubGlobal('navigator', {})],
    ])('warns when the browser refuses the constructor and the service worker %s', async (_, mockNavigator) => {
        mockNavigator();
        refuseNotificationConstructor();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await receiveMessage({ summary: 'New message' });

        await waitFor(() =>
            expect(warn).toBeCalledWith(
                'The browser refused to show the notification, and this page has no service worker to show it.',
                expect.any(TypeError)
            )
        );
    });
});
