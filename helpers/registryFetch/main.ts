type PackageSource = {
  manager: string;
  name: string;
  registryUrl: string | null;
  repoUrl?: string | null;
  sourceType?: string | null; // "git", "hg", etc.
};

function splitPipSpecifier(spec: string): { name: string; version?: string } {
  const m = spec.match(/^([a-zA-Z0-9_\-]+)(==([\d\.]+))?/);
  if (m && m[1]) {
    return m[3] 
      ? { name: m[1], version: m[3] }
      : { name: m[1] };

  }
  return { name: spec }; // fallback, at least return something
}

function cleanGitUrl(url: string): string {
  return url.replace(/^git\+/, "");
}

async function getPackageSource(command: string): Promise<PackageSource> {
  const parts = command.trim().split(/\s+/);
  const manager = parts[0] ?? "";
  if (!manager) throw new Error("Could not parse package manager");
  let name = parts[parts.length - 1];

  if (!name) throw new Error("Could not parse package name from command");

  if (manager === "npm" || manager === "yarn" || manager === "pnpm") {
    const registryUrl = `https://registry.npmjs.org/${name}`;
    try {
      const res = await fetch(registryUrl);
      const data = await res.json();
      const latest = data["dist-tags"]?.latest;
      const repoField = latest ? data.versions[latest]?.repository : undefined;

      let repoUrl: string | null = null;
      let sourceType: string | null = null;

      if (repoField) {
        if (typeof repoField === "string") {
          repoUrl = cleanGitUrl(repoField);
          if (repoField.startsWith("git+")) sourceType = "git";
        } else if (typeof repoField === "object" && repoField.url) {
          repoUrl = cleanGitUrl(repoField.url);
          if (repoField.type) sourceType = repoField.type;
        }
      }

      return { manager: "npm", name, registryUrl, repoUrl, sourceType };
    } catch (err) {
      console.error("Error fetching npm metadata:", err);
      return { manager: "npm", name, registryUrl, repoUrl: null };
    }
  }

  if (manager === "pip" || manager === "pip3") {
    const { name: pkgName } = splitPipSpecifier(name);
    const registryUrl = `https://pypi.org/pypi/${pkgName}/json`;
    try {
      const res = await fetch(registryUrl);
      await res.json(); // not used, but checked
      return { manager: "pip", name: pkgName, registryUrl };
    } catch (err) {
      console.error("Error fetching PyPI metadata:", err);
      return { manager: "pip", name: pkgName, registryUrl, repoUrl: null };
    }
  }

  if (manager === "cargo") {
    const registryUrl = `https://crates.io/api/v1/crates/${name}`;
    try {
      const res = await fetch(registryUrl);
      const data = await res.json();
      const repoUrl: string | null = data.crate?.repository ?? null;
      return { manager: "cargo", name, registryUrl, repoUrl };
    } catch (err) {
      console.error("Error fetching crates.io metadata:", err);
      return { manager: "cargo", name, registryUrl, repoUrl: null };
    }
  }

  if (manager === "go") {
    let repoUrl: string | null = null;
    if (/^https?:\/\//.test(name)) {
      repoUrl = name;
    } else if (name.includes(".")) {
      repoUrl = `https://${name}`;
    }
    return { manager: "go", name, registryUrl: null, repoUrl, sourceType: "git" };
  }

  // Handle direct git installs (pip/npm style)
  if (name.startsWith("git+")) {
    return {
      manager,
      name,
      registryUrl: null,
      repoUrl: cleanGitUrl(name ?? ""),
      sourceType: "git"
    };
  }
  throw new Error(`Unsupported package manager: ${manager}`);
}

// Example usage
(async () => {
  const tests = [
    "npm i express",
    "yarn add react",
    "pnpm install axios",
    "pip install numpy",
    "pip install numpy==1.21.0",
    "pnpm i @scope/private-package",
    "pip install ./my_package/",
    "pip install git+https://github.com/psf/requests.git",
    "npm install git+https://github.com/user/repo.git",
    "cargo install serde",
    "go get github.com/pkg/errors",
    "pip3 install requests",
  ];

  for (const cmd of tests) {
    console.log(await getPackageSource(cmd));
  }
})();
