// The host owns the filesystem. Only typed journal operations cross the boundary.
export function createHost(bridge) {
    const pending = new Map();
    let requestId = 0;
    bridge?.addEventListener('message', ({ data }) => {
        const { id, result, error } = data;
        const call = pending.get(id);
        if (!call)
            return;
        pending.delete(id);
        if (error)
            call.reject(new Error(error));
        else
            call.resolve(result);
    });
    return function host(op, fields = {}) {
        return new Promise((resolve, reject) => {
            if (!bridge)
                throw new Error('Откройте «Журнал работ» через приложение.');
            const id = ++requestId;
            pending.set(id, { resolve, reject });
            try {
                bridge.postMessage({ ...fields, id, op });
            }
            catch (error) {
                pending.delete(id);
                reject(error);
            }
        });
    };
}
