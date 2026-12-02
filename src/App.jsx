import { AppProvider, useApp } from "./context/AppContext";
import LoginPage from "./pages/LoginPage";
import LguLayout from "./pages/lgu/LguLayout";
import Create_Signup_Admin from "./pages/Admin/Create_Signup_Admin";

function Router() {
  const { screen } = useApp();
  switch (screen) {
    case "head_of_office":
    case "personnel":
    case "viewer":
    case "admin":
    case "lgu":
    case "guest":
      return <LguLayout />;
    case "adminSignup":
      return <Create_Signup_Admin />;
    default:
      return <LoginPage />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <Router />
    </AppProvider>
  );
}