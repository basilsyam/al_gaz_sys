// @vitest-environment jsdom
import { test, expect } from "vitest";
import { render } from "@testing-library/react";
import { digits } from "./api";
import { AppButton, Cylinder } from "./ui";
test("preserves zeros", () => expect(digits(" ٠۰١۲3 ")).toBe("00123"));
test("loading blocks submission", () =>
  expect(
    render(<AppButton loading />)
      .getByRole("button")
      .hasAttribute("disabled"),
  ).toBe(true));
test("Arabic cylinder label", () =>
  expect(
    render(<Cylinder status="EMPTY_COLLECTED" />).getByText(
      "تم استلام الجرة الفارغة",
    ),
  ).toBeTruthy());
