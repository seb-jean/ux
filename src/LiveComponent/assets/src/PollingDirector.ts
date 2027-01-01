import type Component from './Component';

export default class {
    component: Component;
    isPollingActive = true;
    polls: Array<{ actionName: string; duration: number; keepAlive: boolean }>;
    pollingIntervals: number[] = [];
    private missedPolls: Set<() => void> = new Set();

    constructor(component: Component) {
        this.component = component;
    }

    addPoll(actionName: string, duration: number, keepAlive = false) {
        this.polls.push({ actionName, duration, keepAlive });

        if (this.isPollingActive) {
            this.initiatePoll(actionName, duration, keepAlive);
        }
    }

    startAllPolling(): void {
        if (this.isPollingActive) {
            return; // already active!
        }

        this.isPollingActive = true;
        this.polls.forEach(({ actionName, duration, keepAlive }) => {
            this.initiatePoll(actionName, duration, keepAlive);
        });
    }

    stopAllPolling(): void {
        this.isPollingActive = false;
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        this.missedPolls = new Set();
        this.pollingIntervals.forEach((interval) => {
            clearInterval(interval);
        });
        this.pollingIntervals = [];
    }

    clearPolling(): void {
        this.stopAllPolling();
        this.polls = [];
        // set back to "is polling" status
        this.startAllPolling();
    }

    private onVisibilityChange = (): void => {
        if (document.hidden || !this.missedPolls.size) {
            return;
        }

        const missedPolls = this.missedPolls;
        // restart the timers, or the next poll could follow the missed one right away
        this.stopAllPolling();
        this.startAllPolling();
        missedPolls.forEach((callback) => callback());
    };

    private initiatePoll(actionName: string, duration: number, keepAlive: boolean): void {
        let callback: () => void;
        if (actionName === '$render') {
            callback = () => {
                this.component.render();
            };
        } else {
            callback = () => {
                this.component.action(actionName, {}, 0);
            };
        }

        const timer = window.setInterval(() => {
            if (document.hidden && !keepAlive) {
                this.missedPolls.add(callback);

                return;
            }

            callback();
        }, duration);
        this.pollingIntervals.push(timer);
        document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
}
