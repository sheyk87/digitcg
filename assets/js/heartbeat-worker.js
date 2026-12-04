let heartbeatTimer = null;

self.addEventListener('message', (ev) => {
    if (ev.data === 'start') {
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
            self.postMessage('tick');
        }, 1500);
    } else if (ev.data === 'stop') {
        if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
    }
});
