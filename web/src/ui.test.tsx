import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { useSort } from "./ui";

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
