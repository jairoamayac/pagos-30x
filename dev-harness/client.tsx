// Router mínimo para probar las pantallas sin Next.js (mismo código de UI).
import { createRoot } from "react-dom/client";
import HomeScreen from "../src/ui/screens/HomeScreen";
import NewGoalScreen from "../src/ui/screens/NewGoalScreen";
import GoalScreen from "../src/ui/screens/GoalScreen";
import CreditScreen from "../src/ui/screens/CreditScreen";
import CrecerScreen from "../src/ui/screens/CrecerScreen";
import PassportScreen from "../src/ui/screens/PassportScreen";
import ShareScreen from "../src/ui/screens/ShareScreen";
import PermissionsScreen from "../src/ui/screens/PermissionsScreen";
import VerifyScreen from "../src/ui/screens/VerifyScreen";
import CommitteeScreen from "../src/ui/screens/CommitteeScreen";
import AppealScreen from "../src/ui/screens/AppealScreen";

const p = window.location.pathname;
const m = (re: RegExp) => p.match(re)?.[1];
const el =
  p === "/" ? <HomeScreen /> :
  p === "/metas/nueva" ? <NewGoalScreen /> :
  m(/^\/metas\/([^/]+)$/) ? <GoalScreen id={m(/^\/metas\/([^/]+)$/)!} /> :
  p === "/crecer" ? <CrecerScreen /> :
  p === "/credito" ? <CreditScreen /> :
  p === "/historial" ? <PassportScreen /> :
  p === "/compartir" ? <ShareScreen /> :
  p === "/permisos" ? <PermissionsScreen /> :
  p === "/comite" ? <CommitteeScreen /> :
  p === "/apelar" ? <AppealScreen /> :
  m(/^\/verificar\/([^/]+)$/) ? <VerifyScreen id={m(/^\/verificar\/([^/]+)$/)!} /> :
  <div>404</div>;
createRoot(document.getElementById("root")!).render(el);
