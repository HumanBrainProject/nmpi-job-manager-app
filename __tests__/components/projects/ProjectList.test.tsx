import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import ProjectList from "../../../src/components/projects/ProjectList";
import { projects } from "../../fixtures";
import type { Project } from "../../../src/types";

const collabProjects = projects["neuromorphic-testing"];

// ProjectList uses useFetcher, which requires a data router (createMemoryRouter),
// not a plain BrowserRouter.
function renderProjectList(projectList: Project[]) {
  const router = createMemoryRouter(
    [
      {
        path: "/:collabId/projects/",
        element: <ProjectList collab="neuromorphic-testing" projects={projectList} />,
      },
    ],
    { initialEntries: ["/neuromorphic-testing/projects/"] }
  );
  return render(<RouterProvider router={router} />);
}

describe("ProjectList", () => {
  test("renders a card for each project", () => {
    renderProjectList(collabProjects);

    for (const project of collabProjects) {
      expect(screen.getByRole("heading", { name: project.title })).toBeDefined();
    }
  });

  test("always offers a button to request a new quota", () => {
    renderProjectList(collabProjects);
    expect(screen.getByRole("button", { name: /Request a compute quota/i })).toBeDefined();
  });

  test("puts the request button before the existing requests", () => {
    renderProjectList(collabProjects);
    const button = screen.getByRole("button", { name: /Request a compute quota/i });
    const firstProject = screen.getByRole("heading", { name: collabProjects[0].title });
    expect(button.compareDocumentPosition(firstProject) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("renders just the request card when there are no projects", () => {
    renderProjectList([]);
    expect(screen.getByRole("button", { name: /Request a compute quota/i })).toBeDefined();
    expect(screen.getByText("Compute quota requests")).toBeDefined();
  });
});
