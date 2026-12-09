import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";

import { CssBaseline } from "@mui/material";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { green } from "@mui/material/colors";

import initAuth, { checkPermissions } from "./auth";
import ErrorPage from "./components/general/ErrorPage";
import { RequestedCollabContext, AuthContext, StatusContext } from "./context";

import { serverInfo } from "./datastore";
import Home, { getLoader as collabLoader } from "./routes/home";
import JobListRoute, { getLoader as jobListLoader } from "./routes/jobs";
import JobDetailRoute, { getLoader as jobLoader, actionOnJob } from "./routes/job-detail";
import { JobCreationRoute, JobEditAndResubmitRoute, submitJob } from "./routes/job-creation";
import ProjectListRoute, { getLoader as projectListLoader } from "./routes/projects";
import { updateProject } from "./routes/project-detail";
import AdminRoute from "./routes/admin";
import type { Auth } from "./types";
import { getRequestedCollabId } from "./utils";

// Define routes

function getRouter(keycloak: Auth) {
  return createBrowserRouter([
    {
      path: "/",
      element: <Home />,
      errorElement: <ErrorPage />,
      loader: collabLoader(keycloak),
    },
    {
      path: "/:collabId/jobs/",
      element: <JobListRoute />,
      errorElement: <ErrorPage />,
      loader: jobListLoader(keycloak),
    },
    {
      path: "/:collabId/jobs/new",
      element: <JobCreationRoute />,
      errorElement: <ErrorPage />,
      action: submitJob(keycloak),
    },
    {
      path: "/:collabId/jobs/:jobId",
      element: <JobDetailRoute />,
      errorElement: <ErrorPage />,
      loader: jobLoader(keycloak),
      action: actionOnJob(keycloak),
    },
    {
      path: "/:collabId/jobs/:jobId/new",
      element: <JobEditAndResubmitRoute />,
      errorElement: <ErrorPage />,
      loader: jobLoader(keycloak),
    },
    {
      path: "/:collabId/projects/",
      element: <ProjectListRoute />,
      errorElement: <ErrorPage />,
      loader: projectListLoader(keycloak),
      action: updateProject(keycloak),
    },
    {
      path: "/admin",
      element: <AdminRoute />,
      errorElement: <ErrorPage />,
    },
  ]);
}

// Define theme

const theme = createTheme({
  typography: {
    h2: {
      fontSize: "1.6rem",
    },
    h3: {
      fontSize: "1.3rem",
    },
    h4: {
      fontSize: "1.2rem",
    },
  },
  palette: {
    primary: {
      main: green[700],
    },
    background: {
      default: "#f7f7f7",
    },
  },
});

// Authenticate, then render the app

async function renderApp(auth: Auth) {
  const requestedCollabId = getRequestedCollabId(document.location.href);
  const about = await serverInfo();
  console.log(about);
  const status = about.status;

  // Determine whether the user is a platform administrator before first render, so the
  // admin section and its toolbar link can be gated on `auth.isAdmin`. In dev with a dev
  // token, skip the real userinfo lookup (which would hit the live IAM via the CORS proxy)
  // and take the admin flag from VITE_DEV_ADMIN instead.
  if (import.meta.env.DEV && import.meta.env.VITE_DEV_TOKEN) {
    auth.isAdmin = import.meta.env.VITE_DEV_ADMIN === "true";
  } else {
    await checkPermissions(auth).catch((err) => console.error(err));
  }

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <StatusContext.Provider value={status}>
          <AuthContext.Provider value={auth}>
            <RequestedCollabContext.Provider value={requestedCollabId}>
              <RouterProvider router={getRouter(auth)} />
            </RequestedCollabContext.Provider>
          </AuthContext.Provider>
        </StatusContext.Provider>
      </ThemeProvider>
    </React.StrictMode>
  );
}

// In development, if VITE_DEV_TOKEN is set in .env.local, use it directly.
// Otherwise fall through to the normal Keycloak login flow.
// See .env.local.example for setup instructions.
if (import.meta.env.DEV && import.meta.env.VITE_DEV_TOKEN) {
  window.addEventListener("DOMContentLoaded", () =>
    renderApp({ token: import.meta.env.VITE_DEV_TOKEN })
  );
} else {
  window.addEventListener("DOMContentLoaded", () => initAuth(renderApp));
}
