import { MotionConfig } from "motion/react";
import { usePath } from "./lib/nav";
import { CreatePage } from "./pages/CreatePage";
import { PresenterPage } from "./pages/PresenterPage";
import { ViewerPage } from "./pages/ViewerPage";

export default function App() {
  // Respect prefers-reduced-motion for every motion component (transforms and layout are skipped).
  return (
    <MotionConfig reducedMotion="user">
      <Routes />
    </MotionConfig>
  );
}

function Routes() {
  const path = usePath();
  const parts = path.split("/").filter(Boolean);

  if (parts[0] === "p" && parts[1]) {
    const code = decodeURIComponent(parts[1]).toUpperCase();
    return (
      <PresenterPage
        key={code}
        code={code}
        pathToken={parts[2] ? decodeURIComponent(parts[2]) : null}
      />
    );
  }
  if (parts[0] === "v" && parts[1]) {
    const code = decodeURIComponent(parts[1]).toUpperCase();
    return <ViewerPage key={code} code={code} />;
  }
  return <CreatePage />;
}
