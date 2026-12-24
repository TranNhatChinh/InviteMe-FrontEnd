import assert from "node:assert/strict";
import test from "node:test";
import {
  chosenTemplateStudio,
  withChosenTemplate,
} from "../src/features/weddings/lib/chosen-template";

test("a chosen template is carried in the address of every step before the studio", () => {
  assert.equal(withChosenTemplate("/weddings/new", {}), "/weddings/new");
  assert.equal(
    withChosenTemplate("/weddings/new", { invitationTemplate: "hoa & lá" }),
    "/weddings/new?invitationTemplate=hoa+%26+l%C3%A1",
  );
  assert.equal(
    withChosenTemplate("/weddings/1/receptions?create=1", { paperTemplate: "p1" }),
    "/weddings/1/receptions?create=1&paperTemplate=p1",
  );
});

test("each kind of template opens its own studio", () => {
  assert.equal(chosenTemplateStudio("/weddings/1", {}), null);
  assert.equal(
    chosenTemplateStudio("/weddings/1", { invitationTemplate: "a" }),
    "/weddings/1/studio?template=a",
  );
  assert.equal(
    chosenTemplateStudio("/weddings/1/receptions/2", { paperTemplate: "p1" }),
    "/weddings/1/receptions/2/studio?mode=print&paper=p1",
  );
});
