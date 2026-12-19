
function isNodeReady(node) {
    return Boolean(node && node.state === 1 && node.sessionId);
}

async function waitForNodeConnection(manager, maxWaitTime = 5000) {
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitTime) {
        if (hasAvailableNodes(manager)) {
            return true;
        }

        await new Promise(resolve => setTimeout(resolve, 100));
    }

    return false;
}

function hasAvailableNodes(manager) {
    if (!manager?.shoukaku?.nodes) return false;
    return [...manager.shoukaku.nodes.values()].some(isNodeReady);
}

function getAvailableNode(manager) {
    if (!manager?.shoukaku?.nodes) return null;
    return [...manager.shoukaku.nodes.values()].find(isNodeReady) || null;
}

module.exports = {
    isNodeReady,
    waitForNodeConnection,
    hasAvailableNodes,
    getAvailableNode
};
