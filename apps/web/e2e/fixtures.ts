import { expect, test as base, type Page } from "@playwright/test";

/**
 * Notes down two kinds of trouble on a page: script errors, and anything the
 * Content-Security-Policy (next.config.mjs) refused to load.
 */
export async function watch(page: Page, problems: string[]) {
  page.on("pageerror", (error) => problems.push(`script error: ${error.message}`));
  page.on("console", (message) => {
    if (message.text().startsWith("CSP ")) problems.push(message.text());
  });
  // Runs inside the browser before the page's own scripts.
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.log(`CSP ${event.effectiveDirective} refused ${event.blockedURI || "inline"}`);
    });
  });
}

/** Playwright's `test`, plus: fail if the test's page had any trouble. */
export const test = base.extend<{ noProblems: void }>({
  noProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      await watch(page, problems);
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
