import { Link } from "react-router-dom"

import { APP_PATHS } from "../../routes"
import SettingsIcon from "../ui/SettingsIcon"

function StatsTitle({ title = "Stats" }: { title?: string }) {
  return (
    <header className="stats-title-row">
      <h1>{title}</h1>
      <Link to={APP_PATHS.settings} className="stats-settings-link" aria-label="Settings" title="Settings">
        <SettingsIcon name="settings" />
      </Link>
    </header>
  )
}

export default StatsTitle
