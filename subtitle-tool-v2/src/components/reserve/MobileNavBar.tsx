import React, { useCallback } from 'react';
import { NavLink } from 'react-router-dom';

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  requireAuth?: boolean;
}

interface MobileNavBarProps {
  items: NavItem[];
  onUnauthorized?: (path: string) => void;
  isAuthenticated?: boolean;
}

const MobileNavBar: React.FC<MobileNavBarProps> = ({
  items,
  onUnauthorized,
  isAuthenticated = true,
}) => {
  const handleClick = useCallback(
    (e: React.MouseEvent, item: NavItem) => {
      if (item.requireAuth && !isAuthenticated) {
        e.preventDefault();
        onUnauthorized?.(item.path);
      }
    },
    [isAuthenticated, onUnauthorized]
  );

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex justify-around items-center py-2 z-40 md:hidden">
      {items.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) =>
            `flex flex-col items-center gap-1 text-xs no-underline px-3 py-1 ${
              isActive ? 'text-purple-600' : 'text-gray-500 hover:text-purple-400'
            }`
          }
          onClick={(e) => handleClick(e, item)}
        >
          {item.icon}
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
};

export default MobileNavBar;
