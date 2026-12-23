import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { HeaderSlotProvider } from "@/lib/header-slot";
import { authState } from "@/test/auth-harness";
import { Header } from "./Header";
import { sectionTitle } from "./nav";

vi.mock("./GlobalSearch", () => ({ SearchDialog: () => null, SearchField: () => null, useSearchDialog: () => ({ open: false, setOpen: () => {}, show: () => {}, restoreFocus: () => {} }) }));

it("names every page's section in the desktop bar", () => {
  for (const [path, name] of [["/", "Fixtures"], ["/fixture/x/fancy", "Fixtures"], ["/props", "Player props"], ["/player/42", "Player props"], ["/fancy", "Fancy"], ["/tips", "Tips"], ["/leagues", "Leagues"], ["/league/9", "Leagues"], ["/competitions", "Leagues"], ["/team/3", "Teams"], ["/teams", "Teams"], ["/venue/7", "Grounds"], ["/umpire/1", "Umpires"], ["/terms-of-use", "Terms"], ["/nowhere", ""]] as const) expect(sectionTitle(path), path).toBe(name);
});

it("Sign in and Sign up open the same window", async () => {
  authState.user = null;
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/props"]}><SidebarProvider><HeaderSlotProvider><Header /></HeaderSlotProvider></SidebarProvider></MemoryRouter></QueryClientProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
  expect(authState.openSignIn).toHaveBeenCalledTimes(2);
});
