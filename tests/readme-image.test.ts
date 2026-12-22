import assert from "node:assert/strict";
import { test } from "node:test";
import { readmeImage, remarkReadmeImages } from "@/components/room/readmeImage";

const repo = "https://github.com/DotanVG/video-director-skill";
const raw = "https://raw.githubusercontent.com/DotanVG/video-director-skill";

test("README only loads raster images belonging to the current GitHub repository", () => {
  assert.equal(readmeImage(repo, "./examples/a.gif"), raw + "/HEAD/examples/a.gif");
  assert.equal(readmeImage(repo, repo + "/blob/main/examples/a.gif?raw=1"), raw + "/main/examples/a.gif");
  assert.equal(readmeImage(repo, raw + "/main/a.gif"), raw + "/main/a.gif");
  for (const input of ["https://tracker.example/a.gif", "https://raw.githubusercontent.com/DotanVG/other/HEAD/a.gif",
    "https://raw.githubusercontent.com.evil/DotanVG/video-director-skill/HEAD/a.gif", "//raw.githubusercontent.com/a",
    "data:image/gif;base64,abc", "javascript:alert(1)", "icons/a.svg", "../a.gif", "icons/%2e%2e/a.gif",
    "icons/%2Fext/a.gif", "https://user@raw.githubusercontent.com/DotanVG/video-director-skill/HEAD/a.gif"]) {
    assert.equal(readmeImage(repo, input), undefined, input);
  }
});

test("README image plugin extracts safe img attributes, never passes through raw HTML", () => {
  const root = { type: "root", children: [{ type: "html",
    value: '<picture><source srcset="https://tracker.example/a.gif"><img alt="demo" src="./demo.gif" onload="alert(1)"></picture><img src="https://tracker.example/i.gif"> <!-- <img src="./comment.gif"> -->' }] };
  remarkReadmeImages(repo)()(root);
  assert.deepEqual(root.children, [{ type: "paragraph", children: [{ type: "image", url: raw + "/HEAD/demo.gif", alt: "demo" }] }]);
});
