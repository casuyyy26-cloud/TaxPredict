import "./dark-mode.css";
import "./styles/ui.css";
import { AppProvider, useApp } from "./context/AppContext";
import { ThemeProvider } from "./context/ThemeContext";
import { FeedbackProvider } from "./components/ui/Feedback";
import LoginPage from "./pages/LoginPage";
import LguLayout from "./pages/lgu/LguLayout";
import Create_Signup_Visitor from "./pages/Visitor/Create_Signup_Visitor";
import Create_Signup_Admin from "./pages/Admin/Create_Signup_Admin";

function Router() {
  const { screen, currentUser } = useApp();

  if (!currentUser && screen !== "signup" && screen !== "adminSignup") {
    return <LoginPage />;
  }

  switch (screen) {
    case "head_of_office":
    case "personnel":
    case "viewer":
    case "lgu":
    case "admin":
    case "guest":
      return <LguLayout />;
    case "adminSignup":
      return <Create_Signup_Admin />;
    case "signup":
      return <Create_Signup_Visitor />;
    default:
      return <LoginPage />;
  }
}

export default function App() {
  return (
    <ThemeProvider>
      <FeedbackProvider>
        <AppProvider>
          <Router />
        </AppProvider>
      </FeedbackProvider>
    </ThemeProvider>
  );
}