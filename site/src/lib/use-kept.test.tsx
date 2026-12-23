import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useKept } from "./use-kept";

function Home() {
  const nav = useNavigate();
  const [, setSp] = useSearchParams();
  const [pick, setPick] = useKept("chip", "first");
  return (
    <>
      <output>{pick}</output>
      <button onClick={() => setPick("second")}>pick</button>
      <button onClick={() => setSp({ view: "pre" }, { replace: true })}>replace</button>
      <button onClick={() => nav("/player")}>player</button>
    </>
  );
}
function Player() {
  const nav = useNavigate();
  return <><button onClick={() => nav(-1)}>back</button><button onClick={() => nav("/")}>home</button></>;
}
const app = () => render(
  <MemoryRouter>
    <Routes><Route path="/" element={<Home />} /><Route path="/player" element={<Player />} /></Routes>
  </MemoryRouter>,
);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const shown = () => screen.getByRole("status").textContent;

describe("useKept", () => {
  it("gives Back the selection the page was left with, also after a query replace", () => {
    app();
    click("pick");
    click("replace");
    click("player");
    click("back");
    expect(shown()).toBe("second");
  });
  it("starts a newly opened page from the initial value", () => {
    app();
    click("pick");
    click("player");
    click("home"); // a push, not Back
    expect(shown()).toBe("first");
  });
});
