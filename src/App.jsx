import { AppProvider, useApp } from "./context/AppContext";
import LoginPage from "./pages/LoginPage";
import LguLayout from "./pages/lgu/LguLayout";
import Create_Signup_Admin from "./pages/Admin/Create_Signup_Admin";

function Router() {
  const { screen, auth } = useApp();

  if (screen === "createPersonnel" || screen === "adminSignup") {
    return <Create_Signup_Admin />;
  }

  if (
    screen === "personnel" ||
    screen === "head_of_office" ||
    screen === "viewer" ||
    auth
  ) {
    return <LguLayout />;
  }

  return <LoginPage />;
}

export default function App() {
  return (
    <AppProvider>
      <Router />
    </AppProvider>
  );
}