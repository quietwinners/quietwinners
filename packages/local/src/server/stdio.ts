// Concurrent line-delimited JSON-RPC 2.0 MCP server over standard input and output.
import { createInterface } from "node:readline";

import {
  handleMcpMessage,
  MCP_CONTRACT,
  SELF_HOSTED_TOOL_NAMES,
  type ToolDispatcher,
} from "@quietwinners/core";

export interface StdioServerOptions {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  errorOutput?: NodeJS.WritableStream;
  instructions?: string;
  maxConcurrency?: number;
}

export function startStdioMcpServer(
  dispatch: ToolDispatcher,
  options: StdioServerOptions = {},
): Promise<void> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const errorOutput = options.errorOutput ?? process.stderr;
  const maxConcurrency = Math.max(1, options.maxConcurrency ?? 8);

  return new Promise((resolve) => {
    const rl = createInterface({
      input,
      crlfDelay: Infinity,
    });

    const pendingLines: string[] = [];
    const inFlight = new Set<Promise<void>>();
    let closed = false;

    const maybeDone = () => {
      if (closed && inFlight.size === 0 && pendingLines.length === 0) {
        resolve();
      }
    };

    const pump = () => {
      while (inFlight.size < maxConcurrency && pendingLines.length > 0) {
        const line = pendingLines.shift()!;
        const task = (async () => {
          try {
            // A self-hosted server lists only its own tools, with instructions written for them.
            const reply = await handleMcpMessage(line, dispatch, {
              instructions: options.instructions ?? MCP_CONTRACT.localInstructions,
              tools: SELF_HOSTED_TOOL_NAMES,
              selfHosted: true,
            });
            if (reply.body !== null) {
              output.write(`${JSON.stringify(reply.body)}\n`);
            }
          } catch (err) {
            errorOutput.write(
              `[quietwinners] stdio error: ${err instanceof Error ? err.message : String(err)}\n`,
            );
          }
        })();
        inFlight.add(task);
        task.finally(() => {
          inFlight.delete(task);
          pump();
          maybeDone();
        });
      }
    };

    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      pendingLines.push(trimmed);
      pump();
    });

    rl.on("close", () => {
      closed = true;
      maybeDone();
    });
  });
}
