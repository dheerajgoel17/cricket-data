import { describe, expect, it } from "vitest";
import { shortDismissal, shortName, surname } from "./scorecard-names";

describe("scorecard short forms", () => {
  it("shortName is initial + surname, keeping particles", () => {
    expect(shortName("Najmul Hossain Shanto")).toBe("N Shanto");
    expect(shortName("Yasir Ali")).toBe("Y Ali");
    expect(shortName("Quinton de Kock")).toBe("Q de Kock");
    expect(shortName("Mehidy Hasan Miraz")).toBe("M Miraz");
    expect(shortName("Shoaib")).toBe("Shoaib");
    expect(shortName("")).toBe("");
  });

  it("surname drops the given names but keeps a particle", () => {
    expect(surname("Dewald Brevis")).toBe("Brevis");
    expect(surname("Quinton de Kock")).toBe("de Kock");
    expect(surname("Ngidi")).toBe("Ngidi");
  });

  it("shortDismissal writes fielders and bowlers by surname on one line", () => {
    expect(shortDismissal("c Dewald Brevis b Lungi Ngidi")).toBe("c Brevis b Ngidi");
    expect(shortDismissal("c Lhuan-dre Pretorius b Keshav Maharaj")).toBe("c Pretorius b Maharaj");
    expect(shortDismissal("lbw b Duan Jansen")).toBe("lbw b Jansen");
    expect(shortDismissal("b Duan Jansen")).toBe("b Jansen");
    expect(shortDismissal("c & b Tristan Stubbs")).toBe("c & b Stubbs");
    expect(shortDismissal("c b Keshav Maharaj")).toBe("c b Maharaj"); // the catcher is unknown
    expect(shortDismissal("st b Keshav Maharaj")).toBe("st b Maharaj");
    expect(shortDismissal("st Quinton de Kock b Keshav Maharaj")).toBe("st de Kock b Maharaj");
    expect(shortDismissal("run out (Tristan Stubbs)")).toBe("run out (Stubbs)");
    expect(shortDismissal("run out (Tristan Stubbs/Dewald Brevis)")).toBe("run out (Stubbs/Brevis)");
    expect(shortDismissal("hit wicket b Duan Jansen")).toBe("hit wicket b Jansen");
  });

  it("leaves the rest as it came", () => {
    expect(shortDismissal("not out")).toBe("not out");
    expect(shortDismissal("retired hurt")).toBe("retired hurt");
    expect(shortDismissal("c Mendis b Rathnayake")).toBe("c Mendis b Rathnayake");
    expect(shortDismissal(undefined)).toBe("");
  });
});
