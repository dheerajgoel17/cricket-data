import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test } from "vitest";
import { LineTape, tickerPath, type TickerMove } from "./line-ticker";

const mv = (player: string, from: number, to: number): TickerMove => ({ what: "line", t: "line", pid: player, player, stat: "runs", fmt: "T20", match: "India vs Sri Lanka", start_utc: "2026-12-24T13:30:00Z", from, to });
const moves = [mv("A Rout", 23.5, 20.5), mv("B Das", 21.5, 22.5), mv("C Biswal", 28.5, 24.5), mv("D Singh", 28.5, 26.5), mv("E Kumar", 9.5, 10.5)];
const show = () => render(<MemoryRouter><LineTape moves={moves} hrefOf={(m) => `/player/${m.pid}`} /></MemoryRouter>);

beforeEach(() => localStorage.clear());

test("only on the tabs that already read the price file", () => {
  for (const p of ["/", "/props", "/fancy"]) expect(tickerPath(p), p).toBe(true);
  for (const p of ["/tips", "/leagues", "/player/3", "/fixture/x", "/fixture/x/fancy"]) expect(tickerPath(p), p).toBe(false);
});

test("each move is read out once, with its direction, and links to its player", () => {
  show();
  expect(screen.getAllByRole("link")).toHaveLength(moves.length); // the copies that fill the loop are hidden
  expect(screen.getByRole("link", { name: /^A Rout runs 23\.5 → 20\.5 ▼ 3 ?, India vs Sri Lanka: line moved down$/ })).toHaveAttribute("href", "/player/A Rout");
  expect(screen.getByRole("link", { name: /^B Das runs 21\.5 → 22\.5 ▲ 1 ?,.*line moved up$/ })).toHaveTextContent("▲ 1");
});

test("a price names its line and match odds name the side, both to two places", () => {
  const price: TickerMove = { ...mv("F Rana", 1.67, 1.9), what: "price", line: 16.5 }, odds: TickerMove = { ...mv("Seven Rings", 1.95, 1.48), what: "odds", href: "/fixture/x" };
  render(<MemoryRouter><LineTape moves={[odds, price]} hrefOf={(m) => m.href || "/props"} /></MemoryRouter>);
  expect(screen.getByRole("link", { name: /^F Rana runs over 16\.5 @ 1\.67 → 1\.90 ▲ 0\.23 ?, India vs Sri Lanka: price moved up$/ })).toHaveTextContent("F Rana runs over 16.5 @ 1.67 → 1.90 ▲ 0.23");
  expect(screen.getByRole("link", { name: /^Seven Rings to win @ 1\.95 → 1\.48 ▼ 0\.47 ?, India vs Sri Lanka: price moved down$/ })).toHaveAttribute("href", "/fixture/x");
});

test("pause stops the tape and is remembered", () => {
  const { container, unmount } = show();
  fireEvent.click(screen.getByRole("button", { name: "Pause line moves" }));
  expect(container.querySelector(".line-tape")).toHaveAttribute("data-paused");
  unmount(); show();
  expect(screen.getByRole("button", { name: "Play line moves" })).toBeInTheDocument();
});
