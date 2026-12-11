// Wires all six @quietwinners/core ports into a self-contained local teardown runtime.
import {
  createToolDispatcher,
  defaultRegistry,
  type CorePorts,
  type Registry,
  type ToolDispatcher,
} from "@quietwinners/core";

import { LocalBillingPort } from "./billing/localBilling.js";
import { loadLocalConfig, type LocalRuntimeConfig } from "./config.js";
import type { SafeFetchOptions } from "./net/safeFetch.js";
import { LocalJudgmentRunner, RemoteMcpClient } from "./remote/client.js";
import { LocalDataFetcher, type LocalDataFetcherOptions } from "./sources/freeSources.js";
import { LocalPlaybookStore } from "./storage/localPlaybooks.js";
import { SqliteSiteResearchStore } from "./storage/sqlite.js";
import { LocalQuoteVerifier } from "./verify/quoteVerifier.js";

export interface LocalRuntimeOptions {
  dbPath?: string;
  playbooksDir?: string;
  configPath?: string;
  token?: string | null;
  apiUrl?: string;
  viewerOrigin?: string | null;
  registry?: Registry;
  now?: () => Date;
  fetchOptions?: SafeFetchOptions;
  dataFetcherOptions?: Omit<LocalDataFetcherOptions, "remote">;
  remoteFetchImpl?: typeof fetch;
}

export interface LocalRuntime {
  config: LocalRuntimeConfig;
  registry: Registry;
  siteResearch: SqliteSiteResearchStore;
  remote: RemoteMcpClient;
  ports: CorePorts;
  dispatch: ToolDispatcher;
  close(): void;
}

export function createLocalRuntime(options: LocalRuntimeOptions = {}): LocalRuntime {
  const config = loadLocalConfig({
    dbPath: options.dbPath,
    playbooksDir: options.playbooksDir,
    configPath: options.configPath,
    token: options.token,
    apiUrl: options.apiUrl,
    viewerOrigin: options.viewerOrigin,
  });

  const registry = options.registry ?? defaultRegistry();
  const siteResearch = new SqliteSiteResearchStore({
    dbPath: config.dbPath,
    viewerOrigin: config.viewerOrigin,
  });

  const billingSecret = siteResearch.getOrCreateSecret("billing_hmac_secret");
  const billing = new LocalBillingPort(billingSecret);
  const remote = new RemoteMcpClient({
    apiUrl: config.apiUrl,
    token: config.token,
    fetchImpl: options.remoteFetchImpl,
  });

  const quoteVerifier = new LocalQuoteVerifier(options.fetchOptions);
  const dataFetcher = new LocalDataFetcher({
    fetchOptions: options.fetchOptions,
    ...options.dataFetcherOptions,
    remote,
  });
  const judgmentRunner = new LocalJudgmentRunner(remote);
  const clock = { now: options.now ?? (() => new Date()) };
  const playbooks = new LocalPlaybookStore(config.playbooksDir);

  const ports: CorePorts = {
    registry,
    siteResearch,
    quoteVerifier,
    dataFetcher,
    judgmentRunner,
    billing,
    clock,
    remote,
    projects: siteResearch,
    playbooks,
  };

  const dispatch = createToolDispatcher(ports);

  return {
    config,
    registry,
    siteResearch,
    remote,
    ports,
    dispatch,
    close() {
      siteResearch.close();
    },
  };
}
