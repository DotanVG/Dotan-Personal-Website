import assert from "node:assert/strict";
import { test } from "node:test";
import { canCompareArcadeTreatment } from "../components/room/arcadeTreatment";

test("cabinet A/B is available only on the canonical staging alias and loopback", () => {
  for (const hostname of ["dotanv-git-staging-dotanvgs-projects.vercel.app", "localhost", "127.0.0.1"]) {
    assert.equal(canCompareArcadeTreatment(hostname), true, hostname);
  }
  for (const hostname of [
    "dotanv.vercel.app", "dotanv-other-preview.vercel.app", "some-other-host.example",
    "dotanv-git-staging-dotanvgs-projects.vercel.app.example", "localhost.example", "localhost.", "",
  ]) {
    assert.equal(canCompareArcadeTreatment(hostname), false, hostname);
  }
});

