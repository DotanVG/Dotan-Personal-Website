import assert from "node:assert/strict";
import test from "node:test";
import { readmeLink } from "@/components/room/readmeLink";

const repo = "https://github.com/DotanVG/video-director-skill";

test("README navigation resolves GitHub anchors, repository files and explicit HTTPS destinations", () => {
  assert.equal(readmeLink(repo, "#formats-and-platforms"), repo + "#formats-and-platforms");
  assert.equal(readmeLink(repo, "./docs/basics.md"), repo + "/blob/HEAD/docs/basics.md");
  assert.equal(readmeLink(repo, "/DotanVG"), "https://github.com/DotanVG");
  assert.equal(readmeLink(repo, "https://example.com/help"), "https://example.com/help");
});

test("README navigation omits non-HTTPS, ambiguous and out-of-repository relative references", () => {
  for (const href of [undefined, "", "https://", "http://example.com/", "//example.com", " ../docs", "../docs", "file:///readme.md"]) {
    assert.equal(readmeLink(repo, href), undefined);
  }
  assert.equal(readmeLink("https://example.com/DotanVG/demo", "docs"), undefined);
});
