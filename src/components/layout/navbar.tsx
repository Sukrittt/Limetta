import { SiteLogo } from "@/components/site-logo";
import { NavUser } from "@/components/layout/nav-user";

export const Navbar = () => {
  return (
    <div className="sticky top-0 z-40 w-full bg-background flex justify-between items-center py-5 px-8 lg:px-24">
      <div className="relative z-20 flex items-center">
        <SiteLogo className="h-6 md:h-8" />
      </div>
      <div className="flex gap-x-4 items-center">
        <NavUser />
      </div>
    </div>
  );
};
