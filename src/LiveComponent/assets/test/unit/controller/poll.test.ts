/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTest, initComponent, shutdownTests } from '../../tools';

const user = userEvent.setup({ delay: null });

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const setPageHidden = (hidden: boolean) => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    document.dispatchEvent(new Event('visibilitychange'));
};

describe('LiveController polling Tests', () => {
    afterEach(() => {
        shutdownTests();
        vi.restoreAllMocks();
    });

    it('starts a poll', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll>
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        // poll 1
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });
        // poll 2
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 2;
        });

        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 2100,
        });
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 2'), {
            timeout: 2100,
        });
    });

    it('is controllable via modifiers', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(250)|$render">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        // poll 1
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });
        // poll 2
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 2;
        });

        // only wait for about 250ms this time
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 2'), {
            timeout: 300,
        });
    });

    it('can also call a live action', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(250)|saveAction">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        // poll 1
        test.expectsAjaxCall()
            .expectActionCalled('saveAction')
            .serverWillChangeProps((data: any) => {
                data.renderCount = 1;
            });
        // poll 2
        test.expectsAjaxCall()
            .expectActionCalled('saveAction')
            .serverWillChangeProps((data: any) => {
                data.renderCount = 2;
            });

        // only wait for about 250ms this time
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 2'), {
            timeout: 300,
        });
    });

    it('polling should stop if data-poll is removed', async () => {
        const test = await createTest(
            { keepPolling: true, renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} ${data.keepPolling ? 'data-poll="delay(250)|$render"' : ''}>
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        // poll 1
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });
        // poll 2
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 2;
            data.keepPolling = false;
        });

        // only wait for about 250ms this time
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 2'), {
            timeout: 300,
        });
        // wait 500ms more... no more Ajax calls should be made
        const timeoutPromise = new Promise((resolve) => {
            setTimeout(() => {
                resolve(true);
            }, 500);
        });
        await waitFor(() => timeoutPromise, {
            timeout: 750,
        });
    });

    it('stops polling after it disconnects', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
           <div ${initComponent(data)} data-poll="delay(250)|$render">
               <span>Render count: ${data.renderCount}</span>
           </div>
       `
        );

        // poll 1
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });

        // only wait for about 250ms this time
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
        // "remove" our controller from the page
        document.body.innerHTML = '<div>something else</div>';
        // wait 500ms more second... no more Ajax calls should be made
        const timeoutPromise = new Promise((resolve) => {
            setTimeout(() => {
                resolve(true);
            }, 500);
        });
        await waitFor(() => timeoutPromise, {
            timeout: 750,
        });
    });

    it('waits to send the request if request is already happening', async () => {
        const test = await createTest(
            { renderCount: 0, name: 'Ryan' },
            (data: any) => `
            <div ${initComponent(data, { debounce: 1 })} data-poll="delay(50)|$render">
                <input
                    data-model="name"
                    value="${data.name}"
                >

                <span>Name: ${data.name}</span>
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        // First request, from typing (debouncing is set to 1ms)
        test.expectsAjaxCall()
            .expectUpdatedData({ name: 'Ryan Weaver' })
            .serverWillChangeProps((data: any) => {
                data.renderCount = 1;
            })
            .delayResponse(100);

        await user.type(test.queryByDataModel('name'), ' Weaver');

        setTimeout(() => {
            // first poll, should happen after 50 ms, but needs to wait the full 100
            test.expectsAjaxCall().serverWillChangeProps((data: any) => {
                data.renderCount = 2;
            });
        }, 75);

        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'));
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 2'));
    });

    it('pauses while the page is hidden and catches up once it is visible again', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(200)|$render">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        setPageHidden(true);
        await wait(500);
        expect(test.element).toHaveTextContent('Render count: 0');

        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });
        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 2;
        });
        setPageHidden(false);

        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 100,
        });
        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 2'), {
            timeout: 300,
        });
    });

    it('does not poll early when no poll was missed while the page was hidden', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(400)|$render">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        setPageHidden(true);
        setPageHidden(false);
        await wait(200);
        expect(test.element).toHaveTextContent('Render count: 0');

        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });

        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
    });

    it('calls each missed action once when the page is visible again', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(200)|first delay(300)|second">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        setPageHidden(true);
        await wait(790);

        test.expectsAjaxCall()
            .expectActionCalled('first')
            .expectActionCalled('second')
            .serverWillChangeProps((data: any) => {
                data.renderCount = 1;
            })
            .delayResponse(150);
        setPageHidden(false);

        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
        await wait(50);
        expect(test.element).toHaveTextContent('Render count: 1');
    });

    it('keeps polling in a hidden page with the keep-alive modifier', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(200)|keep-alive|$render">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        test.expectsAjaxCall().serverWillChangeProps((data: any) => {
            data.renderCount = 1;
        });
        setPageHidden(true);

        await waitFor(() => expect(test.element).toHaveTextContent('Render count: 1'), {
            timeout: 300,
        });
    });

    it('does not catch up after it disconnects', async () => {
        const test = await createTest(
            { renderCount: 0 },
            (data: any) => `
            <div ${initComponent(data)} data-poll="delay(100)|$render">
                <span>Render count: ${data.renderCount}</span>
            </div>
        `
        );

        setPageHidden(true);
        await wait(250);
        document.body.innerHTML = '<div>something else</div>';
        await wait(10);
        setPageHidden(false);

        await wait(200);
        expect(test.element).toHaveTextContent('Render count: 0');
    });
});
