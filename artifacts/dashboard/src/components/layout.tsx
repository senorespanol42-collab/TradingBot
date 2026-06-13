import { SidebarProvider, Sidebar, SidebarHeader, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuItem, SidebarMenuButton } from "@/components/ui/sidebar";
import { Link, useLocation } from "wouter";
import { Activity, LayoutDashboard, List, ScrollText, TerminalSquare } from "lucide-react";

export function AppLayout({ children }: { children?: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background dark text-foreground font-sans">
        <Sidebar className="border-r border-border bg-sidebar">
          <SidebarHeader className="border-b border-border py-4 px-4">
            <div className="flex items-center gap-2 font-mono text-primary font-bold text-lg tracking-tight">
              <TerminalSquare className="h-5 w-5" />
              STORM_BOT
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={location === "/"}>
                      <Link href="/">
                        <LayoutDashboard className="h-4 w-4" />
                        <span>Terminal</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={location === "/positions"}>
                      <Link href="/positions">
                        <List className="h-4 w-4" />
                        <span>Positions</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={location === "/logs"}>
                      <Link href="/logs">
                        <ScrollText className="h-4 w-4" />
                        <span>Logs</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}
