"use client";

export default function Header() {
  return (
    <header className="site-header">
      <div className="brand">
        <div className="brand-mark">RC</div>
        <span>TRACK DESIGNER</span>
      </div>

      <nav className="header-actions">
        <button className="nav-button">My Tracks</button>
        <button className="nav-button settings-button" aria-label="Settings">
          ⚙
        </button>
        <button className="login-button">Login</button>
      </nav>
    </header>
  );
}
