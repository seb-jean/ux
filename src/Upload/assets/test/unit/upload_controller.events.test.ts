import { describe, it, expect, vi } from 'vitest';
import {
    initResponse,
    mockSuccessfulRemove,
    mockSuccessfulUpload,
    mount,
    okJson,
    pendingUntilAborted,
    queueResponses,
    statusResponse,
    tick,
    triggerFileSelect,
    waitForCompletedItems,
} from './upload_controller_harness';

const EVENTS = [
    'add',
    'start',
    'init',
    'chunk',
    'pause',
    'resume',
    'cancel',
    'remove',
    'retry',
    'error',
    'validation-error',
];

const recordEvents = (element: HTMLElement): Record<string, unknown[]> => {
    const recorded: Record<string, unknown[]> = Object.fromEntries(EVENTS.map((name) => [name, []]));
    for (const name of EVENTS) {
        element.addEventListener(`ux-upload:${name}`, (event) => recorded[name].push((event as CustomEvent).detail));
    }

    return recorded;
};

const fileIdOf = (element: HTMLElement, index = 0): string | undefined =>
    (element.querySelectorAll('.ux-upload__item')[index] as HTMLElement | undefined)?.dataset.fileId;

const click = (element: HTMLElement, action: string): void => {
    (element.querySelector(`.ux-upload__${action}`) as HTMLButtonElement).click();
};

describe('UxUploadController: events', () => {
    it('dispatches add, start, init and chunk with their detail during an upload', async () => {
        const element = await mount();
        const events = recordEvents(element);
        mockSuccessfulUpload('up-events', 'notes.txt', 4, 'text/plain', 'tok-events');

        triggerFileSelect(element, [new File(['data'], 'notes.txt', { type: 'text/plain' })]);
        await waitForCompletedItems(element);

        const fileId = fileIdOf(element);
        const file = { name: 'notes.txt', size: 4, type: 'text/plain' };
        expect(events.add).toEqual([{ fileId, file }]);
        expect(events.start).toEqual([{ fileId, file }]);
        expect(events.init).toEqual([{ uploadId: 'up-events', fileId, resumable: true }]);
        expect(events.chunk).toEqual([{ uploadId: 'up-events', chunkIndex: 0, totalChunks: 1 }]);
    });

    it('dispatches pause, resume and cancel for an upload in flight', async () => {
        const element = await mount();
        const events = recordEvents(element);
        queueResponses(vi.mocked(fetch), [okJson(initResponse('up-flight')), statusResponse()]).mockImplementation(
            pendingUntilAborted
        );

        triggerFileSelect(element, [new File(['data'], 'flight.txt', { type: 'text/plain' })]);
        await vi.waitFor(() => expect(events.init).toHaveLength(1));
        const fileId = fileIdOf(element);

        click(element, 'pause');
        click(element, 'resume');
        click(element, 'cancel');
        await tick();

        expect(events.pause).toEqual([{ fileId }]);
        expect(events.resume).toEqual([{ fileId }]);
        expect(events.cancel).toEqual([{ fileId }]);
        expect(events.remove).toEqual([]);
    });

    it('dispatches cancel then remove when a pending file is cancelled', async () => {
        const element = await mount({ autoUpload: false });
        const events = recordEvents(element);
        triggerFileSelect(element, [new File(['data'], 'pending.txt', { type: 'text/plain' })]);
        // Stimulus binds the actions of the new item on its next mutation callback
        await tick();
        const fileId = fileIdOf(element);

        click(element, 'cancel');

        expect(events.cancel).toEqual([{ fileId }]);
        expect(events.remove).toEqual([{ fileId }]);
        expect(events.start).toEqual([]);
    });

    it('dispatches remove when a completed file is removed', async () => {
        const element = await mount();
        const events = recordEvents(element);
        mockSuccessfulUpload('up-remove-event', 'done.txt', 4, 'text/plain', 'tok-remove-event');
        triggerFileSelect(element, [new File(['data'], 'done.txt', { type: 'text/plain' })]);
        await waitForCompletedItems(element);
        const fileId = fileIdOf(element);

        mockSuccessfulRemove();
        click(element, 'remove');
        await vi.waitFor(() => expect(events.remove).toEqual([{ fileId }]));
    });

    it('dispatches error with the message, then retry', async () => {
        const element = await mount();
        const events = recordEvents(element);
        vi.mocked(fetch).mockResolvedValueOnce({
            ok: false,
            json: () => Promise.resolve({ error: 'Upload initialization failed' }),
        } as Response);

        triggerFileSelect(element, [new File(['data'], 'failing.txt', { type: 'text/plain' })]);
        await vi.waitFor(() => expect(events.error).toHaveLength(1));
        const fileId = fileIdOf(element);
        expect(events.error).toEqual([{ fileId, error: 'Upload initialization failed' }]);

        mockSuccessfulUpload('up-retried', 'failing.txt', 4, 'text/plain', 'tok-retried');
        click(element, 'retry');
        await waitForCompletedItems(element);

        expect(events.retry).toEqual([{ fileId }]);
        expect(events.start).toHaveLength(2);
    });

    it('dispatches validation-error with the rejection message', async () => {
        const element = await mount({ maxSize: 10 });
        const events = recordEvents(element);

        triggerFileSelect(element, [new File(['x'.repeat(100)], 'big.txt', { type: 'text/plain' })]);

        expect(events['validation-error']).toEqual([{ message: 'File too large (max 10 B)' }]);
        expect(events.add).toEqual([]);
    });

    describe('pre-add', () => {
        const original = new File(['original photo'], 'photo.png', { type: 'image/png' });
        const resized = new File(['resized'], 'photo.jpg', { type: 'image/jpeg' });
        type PreAddDetail = {
            files: readonly File[];
            waitUntil: (files: readonly File[] | Promise<readonly File[]>) => void;
        };

        const onPreAdd = (element: HTMLElement, listener: (detail: PreAddDetail, event: Event) => void): void => {
            element.addEventListener('ux-upload:pre-add', (event) => listener((event as CustomEvent).detail, event));
        };

        const names = (element: HTMLElement): (string | null)[] =>
            Array.from(element.querySelectorAll('.ux-upload__name'), (name) => name.textContent);

        const isSubmissionBlocked = (element: HTMLElement): boolean =>
            (element.querySelector('[data-ux-upload-target="input"]') as HTMLInputElement).validity.customError;

        it('gives the selected files before they are added', async () => {
            const element = await mount({ autoUpload: false });
            const listener = vi.fn(({ files }: PreAddDetail) => {
                expect(files).toEqual([original]);
                expect(names(element)).toEqual([]);
            });
            onPreAdd(element, listener);

            triggerFileSelect(element, [original]);

            expect(listener).toHaveBeenCalledOnce();
            expect(names(element)).toEqual(['photo.png']);
        });

        it('checks and uploads the files that the promise resolves to', async () => {
            const element = await mount({ maxSize: resized.size, allowedTypes: ['image/jpeg'] });
            onPreAdd(element, ({ waitUntil }) => waitUntil(Promise.resolve([resized])));
            mockSuccessfulUpload('up-resized', 'photo.jpg', resized.size, 'image/jpeg', 'tok-resized');

            triggerFileSelect(element, [original]);
            await waitForCompletedItems(element);

            expect(names(element)).toEqual(['photo.jpg']);
            const init = JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string);
            expect(init).toMatchObject({ filename: 'photo.jpg', fileSize: resized.size, mimeType: 'image/jpeg' });
        });

        it('refuses a file of the promise that the field does not accept', async () => {
            const element = await mount({ autoUpload: false, allowedTypes: ['image/png'] });
            onPreAdd(element, ({ waitUntil }) => waitUntil([resized]));

            triggerFileSelect(element, [original]);

            await vi.waitFor(() => expect(element.querySelector('.ux-upload__error')).not.toBeNull());
            expect(names(element)).toEqual([]);
        });

        it('adds no file when the event is prevented', async () => {
            const element = await mount({ autoUpload: false });
            onPreAdd(element, (_detail, event) => event.preventDefault());

            triggerFileSelect(element, [original]);
            await tick();

            expect(names(element)).toEqual([]);
            expect(isSubmissionBlocked(element)).toBe(false);
        });

        it.each([
            ['the promise rejects', () => Promise.reject(new Error('Unreadable photo'))],
            ['the promise does not resolve to files', () => Promise.resolve([new Blob(['resized'])] as File[])],
        ])('adds the selected files when %s', async (_case, transform) => {
            const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
            const element = await mount({ autoUpload: false });
            onPreAdd(element, ({ waitUntil }) => waitUntil(transform()));

            triggerFileSelect(element, [original]);

            await vi.waitFor(() => expect(names(element)).toEqual(['photo.png']));
            expect(logged).toHaveBeenCalledOnce();
        });

        it('blocks the submission of the form while the promise is pending', async () => {
            const element = await mount({ autoUpload: false });
            let resolve!: (files: File[]) => void;
            onPreAdd(element, ({ waitUntil }) =>
                waitUntil(new Promise((resolvePromise) => (resolve = resolvePromise)))
            );

            triggerFileSelect(element, [original]);
            expect(isSubmissionBlocked(element)).toBe(true);

            resolve([]);
            await tick();
            expect(isSubmissionBlocked(element)).toBe(false);
            expect(names(element)).toEqual([]);
        });

        it('adds the selections in the order they were made', async () => {
            const element = await mount({ autoUpload: false, multiple: true });
            const delays = [20, 0];
            onPreAdd(element, ({ files, waitUntil }) => {
                const delay = delays.shift();
                if (delay !== undefined) {
                    waitUntil(new Promise((resolve) => setTimeout(() => resolve(files), delay)));
                }
            });

            for (const name of ['slow.txt', 'fast.txt', 'immediate.txt']) {
                triggerFileSelect(element, [new File(['data'], name, { type: 'text/plain' })]);
            }

            await vi.waitFor(() => expect(names(element)).toEqual(['slow.txt', 'fast.txt', 'immediate.txt']));
        });

        it('forgets the selected files when the controller disconnects', async () => {
            const element = await mount({ autoUpload: false });
            onPreAdd(element, ({ files, waitUntil }) =>
                waitUntil(new Promise((resolve) => setTimeout(() => resolve(files), 10)))
            );
            triggerFileSelect(element, [original]);

            element.remove();
            await new Promise((resolve) => setTimeout(resolve, 20));

            expect(names(element)).toEqual([]);
            expect(isSubmissionBlocked(element)).toBe(false);
        });

        it('refuses a promise that comes after the event', async () => {
            const element = await mount({ autoUpload: false });
            let waitUntil!: PreAddDetail['waitUntil'];
            onPreAdd(element, (detail) => {
                waitUntil = detail.waitUntil;
            });

            triggerFileSelect(element, [original]);

            expect(() => waitUntil([resized])).toThrow('waitUntil() can only be called once');
        });

        it('refuses a second promise', async () => {
            const element = await mount({ autoUpload: false });
            onPreAdd(element, ({ waitUntil }) => {
                waitUntil([resized]);
                expect(() => waitUntil([original])).toThrow('waitUntil() can only be called once');
            });

            triggerFileSelect(element, [original]);

            await vi.waitFor(() => expect(names(element)).toEqual(['photo.jpg']));
        });

        it('is not dispatched when the field is full', async () => {
            const element = await mount({ autoUpload: false, maxFiles: 1 });
            triggerFileSelect(element, [original]);
            const listener = vi.fn();
            onPreAdd(element, listener);

            triggerFileSelect(element, [resized]);

            expect(listener).not.toHaveBeenCalled();
            expect(element.querySelector('.ux-upload__error')?.textContent).toBe('Maximum number of files reached');
        });
    });
});
