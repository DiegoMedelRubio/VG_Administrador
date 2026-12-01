import { Nav } from "@/components/layout/Nav";
import { TimerProvider } from "@/components/timer/TimerProvider";
import { TimerBar } from "@/components/timer/TimerBar";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <TimerProvider>
      <Nav />
      <TimerBar />
      <main className="min-h-screen pb-24 lg:pb-10 lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          {children}
        </div>
      </main>
    </TimerProvider>
  );
}
