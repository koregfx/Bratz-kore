import { CircleUserRound, Settings } from "lucide-react";

export function UserNavbar({ name, status, active, onOpen }: {
  name: string;
  status: string;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <footer className="user-navbar">
      <button type="button" onClick={onOpen} aria-current={active ? "page" : undefined}
        aria-label={`Cuenta y configuración de ${name}`} title={`${name} · Configuración`}>
        <CircleUserRound size={28} aria-hidden="true" />
        <span>
          <strong>{name}</strong>
          <small>{status}</small>
        </span>
        <Settings size={17} aria-hidden="true" />
      </button>
    </footer>
  );
}
