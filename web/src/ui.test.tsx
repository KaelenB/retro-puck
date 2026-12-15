import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { Columns, PageHead, Stack, useSort } from "./ui";

interface Row {
  name: string;
  goals: number;
  gaa: number | null;
}

const ROWS: Row[] = [
  { name: "Ann", goals: 1, gaa: 3.1 },
  { name: "Bea", goals: 5, gaa: null },
  { name: "Cy", goals: 3, gaa: 2.2 },
];

function Table() {
  const { rows, header } = useSort(ROWS, { goals: (r) => r.goals, gaa: (r) => r.gaa }, ["gaa"]);
  return (
    <table>
      <thead>
        <tr>
          {header("goals", "G")}
          {header("gaa", "GAA")}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td>{r.name}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const names = () =>
  within(screen.getAllByRole("rowgroup")[1] as HTMLElement)
    .getAllByRole("cell")
    .map((c) => c.textContent);

test("a header click sorts best first, a second click restores the default order", () => {
  render(<Table />);
  expect(names()).toEqual(["Ann", "Bea", "Cy"]);
  fireEvent.click(screen.getByRole("button", { name: "G" }));
  expect(names()).toEqual(["Bea", "Cy", "Ann"]);
  expect(screen.getByRole("columnheader", { name: "G" })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  fireEvent.click(screen.getByRole("button", { name: "G" }));
  expect(names()).toEqual(["Ann", "Bea", "Cy"]);
});

test("ascending columns put the lowest first and missing values last", () => {
  render(<Table />);
  fireEvent.click(screen.getByRole("button", { name: "GAA" }));
  expect(names()).toEqual(["Cy", "Ann", "Bea"]);
  expect(screen.getByRole("columnheader", { name: "GAA" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
});

test("PageHead puts crumbs, title, facts and controls in one header", () => {
  render(
    <PageHead
      title="Harbor City Comets"
      crumbs={<a href="#/teams">Teams</a>}
      meta={<span>32-35-8</span>}
      actions={<button type="button">Playoffs</button>}
    />,
  );
  const head = screen.getByRole("banner");
  expect(within(head).getByRole("heading", { name: "Harbor City Comets" })).toBeVisible();
  expect(within(head).getByRole("link", { name: "Teams" })).toBeInTheDocument();
  expect(within(head).getByText("32-35-8")).toBeInTheDocument();
  expect(within(head).getByRole("button", { name: "Playoffs" })).toBeInTheDocument();
});

test("PageHead can keep its title for screen readers only", () => {
  render(<PageHead title="Game" hideTitle />);
  expect(screen.getByRole("heading", { name: "Game" })).toHaveClass("visually-hidden");
});

test("Columns takes a layout class and Stack stacks its children", () => {
  const { container } = render(
    <Columns layout="main-side">
      <Stack>
        <p>a</p>
      </Stack>
      <p>b</p>
    </Columns>,
  );
  expect(container.firstChild).toHaveClass("cols", "main-side");
  expect(container.querySelector(".stack")).toContainElement(screen.getByText("a"));
});
