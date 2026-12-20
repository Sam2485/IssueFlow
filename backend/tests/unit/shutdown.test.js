import { describe, expect, it, vi } from 'vitest';
import { createShutdownHandler } from '../../src/server.js';

function createMockLogger() {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

describe('Graceful shutdown handler', () => {
  it('closes HTTP server, disconnects DB, and exits with code 0', async () => {
    const server = { close: vi.fn((cb) => cb()) };
    const disconnect = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const logger = createMockLogger();

    const shutdown = createShutdownHandler({ server, disconnect, exit, logger });
    await shutdown('SIGTERM');

    expect(server.close).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('is idempotent when multiple signals arrive', async () => {
    const server = { close: vi.fn((cb) => cb()) };
    const disconnect = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const logger = createMockLogger();

    const shutdown = createShutdownHandler({ server, disconnect, exit, logger });
    await Promise.all([shutdown('SIGINT'), shutdown('SIGTERM')]);

    expect(server.close).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('exits with code 1 when database disconnect fails', async () => {
    const server = { close: vi.fn((cb) => cb()) };
    const disconnect = vi.fn().mockRejectedValue(new Error('Disconnect failed'));
    const exit = vi.fn();
    const logger = createMockLogger();

    const shutdown = createShutdownHandler({ server, disconnect, exit, logger });
    await shutdown('SIGTERM');

    expect(logger.error).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });
});
