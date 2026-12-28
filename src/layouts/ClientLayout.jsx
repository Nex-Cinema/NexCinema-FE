import { lazy, Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Footer from '../components/Footer';
import Navbar from '../components/Navbar';
import ChatLauncher from '../components/Assistant/ChatLauncher';
import { loadAssistantSession } from '../utils/assistantStorage';

const AssistantDialog = lazy(() => import('../components/Assistant/AssistantDialog'));

const ClientLayout = () => {
  const { pathname, hash, search } = useLocation();
  // Shared call links open the controls. Accessing the microphone always
  // requires a separate button press, including after refresh.
  const [request, setRequest] = useState(() => pathname === '/' && new URLSearchParams(search).get('nex') === 'voice' ? {} : null);
  const [history, setHistory] = useState(() => loadAssistantSession());
  const openAssistant = (options = {}) => setRequest(options);
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return (
    <div className="client-cinema min-h-screen bg-(--client-bg) text-(--client-text)">
      <Navbar onOpenAssistant={openAssistant} />
      <main className="cinema-main" data-assistant-open={request ? true : undefined}>
        <Outlet context={{ openAssistant }} />
      </main>
      {!request && <ChatLauncher onClick={() => openAssistant({})} messageCount={history?.messages?.length || 0} />}
      <Suspense fallback={<div className="assistant-loading" role="status"><span className="client-loader" />Đang mở trợ lý…</div>}>
        {request && <AssistantDialog request={request} history={history} onClose={conversation => {
          setHistory(conversation);
          setRequest(null);
        }} />}
      </Suspense>
      <Footer />
    </div>
  );
};

export default ClientLayout;
