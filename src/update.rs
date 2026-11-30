//! Is there a newer Oxicord? The download site (downloads.maxk.net) says which version it offers; the top bar's
//! update button shows the answer and opens the site.

use std::thread;
use std::time::Duration;

use serde_json::Value;

pub const SITE: &str = "https://downloads.maxk.net/";
const LATEST: &str = "https://downloads.maxk.net/latest/oxicord.json";
/// How often to look again while the app stays open.
const EVERY: Duration = Duration::from_secs(6 * 60 * 60);

pub const CURRENT: &str = env!("CARGO_PKG_VERSION");

/// "0.10.1" > "0.9.3": compare the numbers, not the text. Anything unparsable counts as not newer.
pub fn newer(candidate: &str, current: &str) -> bool {
    let parse = |v: &str| -> Option<Vec<u64>> { v.trim().trim_start_matches('v').split('.').map(|p| p.parse().ok()).collect() };
    match (parse(candidate), parse(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

/// The version the site offers, if it can be reached.
pub fn latest(agent: &ureq::Agent) -> Option<String> {
    let text = agent.get(LATEST).call().ok()?.body_mut().read_to_string().ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    let version = v.get("version")?.as_str()?.trim().to_owned();
    (!version.is_empty() && version.len() < 32).then_some(version)
}

/// Check now and then every few hours, handing each answer to `report`.
pub fn spawn(agent: ureq::Agent, report: impl Fn(Option<String>) + Send + 'static) {
    if std::env::var_os("OXICORD_NO_UPDATE").is_some() {
        return;
    }
    let _ = thread::Builder::new().name("update-check".into()).spawn(move || {
        // Let Discord load first; the answer isn't urgent.
        thread::sleep(Duration::from_secs(10));
        loop {
            report(latest(&agent));
            thread::sleep(EVERY);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::newer;

    #[test]
    fn compares_versions_by_number() {
        assert!(newer("0.2.0", "0.1.0"));
        assert!(newer("0.10.0", "0.9.9"));
        assert!(newer("1.0", "0.9.9"));
        assert!(!newer("0.1.0", "0.1.0"));
        assert!(!newer("0.0.9", "0.1.0"));
        assert!(!newer("garbage", "0.1.0"));
    }
}
