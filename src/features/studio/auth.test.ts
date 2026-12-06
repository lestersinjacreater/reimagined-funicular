import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPassword, makeToken, studioMode, validToken } from "./auth";

const withPassword = (password: string | undefined, run: () => void) => {
  const before = process.env.STUDIO_PASSWORD;
  if (password === undefined) delete process.env.STUDIO_PASSWORD;
  else process.env.STUDIO_PASSWORD = password;
  try {
    run();
  } finally {
    if (before === undefined) delete process.env.STUDIO_PASSWORD;
    else process.env.STUDIO_PASSWORD = before;
  }
};

test("the right password works, others don't", () => {
  withPassword("long-secret-phrase", () => {
    assert.equal(checkPassword("long-secret-phrase"), true);
    assert.equal(checkPassword("long-secret-phrasE"), false);
    assert.equal(checkPassword(""), false);
  });
});

test("a session token is valid until it expires", () => {
  withPassword("long-secret-phrase", () => {
    const now = Date.now();
    const token = makeToken(now);
    assert.equal(validToken(token, now + 1000), true);
    assert.equal(validToken(token, now + 31 * 86_400_000), false);
  });
});

test("tampered tokens and old passwords are refused", () => {
  withPassword("long-secret-phrase", () => {
    const token = makeToken();
    const [expires, sig] = token.split(".");
    assert.equal(validToken(`${Number(expires) + 99999}.${sig}`), false);
    assert.equal(validToken("garbage"), false);
    assert.equal(validToken(undefined), false);
    // Changing the password signs everyone out.
    withPassword("a-new-password", () => assert.equal(validToken(token), false));
  });
});

test("without a password the live Studio stays off", () => {
  withPassword(undefined, () => {
    assert.equal(studioMode(), process.env.NODE_ENV === "development" ? "open" : "off");
  });
  withPassword("x", () => assert.equal(studioMode(), "login"));
});
