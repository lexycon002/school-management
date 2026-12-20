import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import StudentRegistrationForm from "./StudentRegistrationForm";

describe("Student registration form", () => {
  it("offers grade levels and explains that Admin assigns the class arm", () => {
    vi.stubGlobal("React", React);
    const markup = renderToStaticMarkup(
      React.createElement(StudentRegistrationForm, {
        grades: [
          { id: 21, label: "JSS1" },
          { id: 22, label: "JSS2" },
          { id: 23, label: "JSS3" },
          { id: 24, label: "SS1" },
          { id: 25, label: "SS2" },
          { id: 26, label: "SS3" },
        ],
      })
    );

    expect(markup).toContain("Grade level");
    for (const grade of ["JSS1", "JSS2", "JSS3", "SS1", "SS2", "SS3"]) {
      expect(markup).toContain(grade);
    }
    expect(markup).toContain("An Admin will assign your class arm");
    expect(markup).not.toContain("JSS1A");
    expect(markup).not.toContain("JSS1B");
  });
});
