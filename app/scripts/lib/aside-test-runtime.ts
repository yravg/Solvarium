import { createReadStream, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { access, copyFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, isAbsolute, join } from 'node:path';
import { isMainThread } from 'node:worker_threads';
import { tmpdir } from 'node:os';
import type { Browser, BrowserType, Download } from 'playwright';

function useNativeFile(download: Download, directory: string, paths: Map<string, string>): void {
  const reportedPath = download.path.bind(download);
  const actualPath = async (): Promise<string> => {
    const guid = basename(await reportedPath());
    const path = paths.get(guid) ?? join(directory, basename(download.suggestedFilename()));
    await access(path);
    return path;
  };
  download.path = actualPath;
  download.saveAs = async path => copyFile(await actualPath(), path);
  download.createReadStream = async () => createReadStream(await actualPath());
}

async function isolateDownloads(browser: Browser, root: string): Promise<void> {
  const session = await browser.newBrowserCDPSession();
  const paths = new Map<string, string>();
  session.on('Browser.downloadProgress', (event: { guid: string; state: string; filePath?: string }) => {
    if (event.state === 'completed' && event.filePath) paths.set(event.guid, event.filePath);
  });
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async options => {
    const context = await newContext(options);
    if (options?.acceptDownloads === false) return context;
    const directory = mkdtempSync(join(root, 'native-'));
    context.once('close', () => rmSync(directory, { recursive: true, force: true }));
    context.on('page', page => page.on('download', download => useNativeFile(download, directory, paths)));
    const newPage = context.newPage.bind(context);
    let configuration: Promise<unknown> | null = null;
    context.newPage = async () => {
      const page = await newPage();
      configuration ??= (async () => {
        const target = await context.newCDPSession(page);
        try {
          const { targetInfo } = await target.send('Target.getTargetInfo');
          await session.send('Browser.setDownloadBehavior', {
            behavior: 'allow',
            browserContextId: targetInfo.browserContextId,
            downloadPath: directory,
            eventsEnabled: true,
          });
        } finally {
          await target.detach();
        }
      })();
      await configuration;
      return page;
    };
    return context;
  };
}

function installAsideRuntime(): void {
  const executable = process.env.ASIDE_EXECUTABLE;
  if (!executable || !isAbsolute(executable) || !executable.endsWith('/Aside.app/Contents/MacOS/Aside') || !existsSync(executable)) {
    throw new Error('Set ASIDE_EXECUTABLE to the installed Aside.app executable.');
  }

  const require = createRequire(import.meta.url);
  const playwright: typeof import('playwright') = require('playwright');
  const optionsFor = (
    options: Parameters<BrowserType['launch']>[0],
  ): Parameters<BrowserType['launch']>[0] => ({
    ...options,
    channel: undefined,
    executablePath: executable,
    args: [...(options?.args ?? []), '--disable-component-extensions-with-background-pages'],
  });

  const launch = playwright.chromium.launch.bind(playwright.chromium);
  playwright.chromium.launch = async options => {
    const root = options?.downloadsPath ?? mkdtempSync(join(tmpdir(), 'solvarium-aside-'));
    const browser = await launch({ ...optionsFor(options), downloadsPath: root });
    if (!options?.downloadsPath) browser.once('disconnected', () => rmSync(root, { recursive: true, force: true }));
    try {
      await isolateDownloads(browser, root);
      return browser;
    } catch (error) {
      await browser.close();
      throw error;
    }
  };

  const launchPersistent = playwright.chromium.launchPersistentContext.bind(playwright.chromium);
  playwright.chromium.launchPersistentContext = (profile, options) => launchPersistent(profile, { ...options, ...optionsFor(options) });
  for (const type of [playwright.firefox, playwright.webkit]) {
    type.launch = async () => { throw new Error('This verification session uses Aside only.'); };
    type.launchPersistentContext = async () => { throw new Error('This verification session uses Aside only.'); };
  }
}

if (isMainThread) installAsideRuntime();
