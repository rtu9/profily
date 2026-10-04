{
  description = "Reproducible application validation toolchain and pinned Floci AZ runtime";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    floci-nix = {
      url = "github:imxade/floci-nix/61275724df52191b0da829d2434d3b2924b1fcd1";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      floci-nix,
    }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
      pkgsFor = system: import nixpkgs { inherit system; };
      terraformVersion = "1.9.8";
      terraformAssets = {
        x86_64-linux = {
          file = "terraform_${terraformVersion}_linux_amd64.zip";
          hash = "sha256-GG4BRfXl8uuXy9eFvHjyG65O8VEZNJ9q1PpTW4OxDfg=";
        };
        aarch64-linux = {
          file = "terraform_${terraformVersion}_linux_arm64.zip";
          hash = "sha256-+FhoeYg0VYI59hSINIhACPJyJUj4QDTJsPYpNLLXPrs=";
        };
      };
    in
    {
      packages = forAllSystems (
        system:
        let
          pkgs = pkgsFor system;
          terraform = pkgs.stdenvNoCC.mkDerivation {
            pname = "terraform";
            version = terraformVersion;
            src = pkgs.fetchurl {
              url = "https://releases.hashicorp.com/terraform/${terraformVersion}/${terraformAssets.${system}.file}";
              hash = terraformAssets.${system}.hash;
            };
            nativeBuildInputs = [ pkgs.unzip ];
            unpackPhase = ''
              mkdir -p source
              unzip "$src" -d source
            '';
            sourceRoot = "source";
            installPhase = ''
              install -Dm755 terraform $out/bin/terraform
            '';
          };
          floci = floci-nix.packages.${system};
          flociAz = floci.floci-az;
          flociAzManaged = pkgs.writeShellApplication {
            name = "floci-az-managed";
            runtimeInputs = [
              pkgs.coreutils
              pkgs.docker
              flociAz
            ];
            text = ''
              set -euo pipefail

              command_name="''${1:-start}"
              if (( $# > 0 )); then shift; fi
              endpoint="''${FLOCI_AZ_ENDPOINT:?FLOCI_AZ_ENDPOINT is required}"
              container="''${FLOCI_AZ_HOSTNAME:?FLOCI_AZ_HOSTNAME is required}"
              port="''${FLOCI_AZ_PORT:?FLOCI_AZ_PORT is required}"
              network="''${FLOCI_AZ_NETWORK_NAME:?FLOCI_AZ_NETWORK_NAME is required}"
              docker_socket="''${FLOCI_DOCKER_SOCKET:-''${DOCKER_HOST:-/var/run/docker.sock}}"

              case "$docker_socket" in
                unix://*) docker_socket="''${docker_socket#unix://}" ;;
              esac

              case "$command_name" in
                start)
                  data_directory="''${FLOCI_AZ_DATA_DIRECTORY:?FLOCI_AZ_DATA_DIRECTORY is required}"
                  mkdir -p "$data_directory"
                  test -S "$docker_socket" || {
                    echo "Floci AZ requires a Docker-compatible daemon socket at $docker_socket." >&2
                    exit 1
                  }
                  base_url="$endpoint"
                  if [[ "''${FLOCI_AZ_TLS_ENABLED:-true}" == "true" ]]; then
                    case "$base_url" in
                      http://*) base_url="https://''${base_url#http://}" ;;
                    esac
                  fi
                  image_ref="$(floci-az load | tail -n 1)"
                  docker network inspect "$network" >/dev/null 2>&1 || docker network create "$network" >/dev/null
                  docker rm --force "$container" >/dev/null 2>&1 || true
                  docker run --detach --name "$container" \
                    --network "$network" \
                    --publish "$port:4577" \
                    --volume "$docker_socket:/var/run/docker.sock" \
                    --volume "$data_directory:/app/data" \
                    --env FLOCI_AZ_STORAGE_MODE="''${FLOCI_AZ_STORAGE_MODE:-memory}" \
                    --env FLOCI_AZ_STORAGE_PERSISTENT_PATH=/app/data \
                    --env FLOCI_AZ_TLS_ENABLED="''${FLOCI_AZ_TLS_ENABLED:-true}" \
                    --env FLOCI_AZ_BASE_URL="$base_url" \
                    --env FLOCI_AZ_SERVICES_DOCKER_NETWORK="$network" \
                    --env FLOCI_AZ_SERVICES_FUNCTIONS_ENABLED=true \
                    --env FLOCI_AZ_SERVICES_SQL_ACCEPT_EULA=Y \
                    --env FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER=managed \
                    --env QUARKUS_HTTP_CORS_ORIGINS="''${QUARKUS_HTTP_CORS_ORIGINS:-}" \
                    --env QUARKUS_HTTP_CORS_ACCESS_CONTROL_ALLOW_CREDENTIALS="''${QUARKUS_HTTP_CORS_ACCESS_CONTROL_ALLOW_CREDENTIALS:-}" \
                    "$image_ref"
                  ;;
                stop)
                  docker rm --force "$container" >/dev/null 2>&1 || true
                  ;;
                logs)
                  docker logs "$container" "$@"
                  ;;
                sql-logs)
                  sql_server="''${FLOCI_SQL_SERVER:?FLOCI_SQL_SERVER is required for sql-logs}"
              sql_container_prefix="''${FLOCI_AZ_SQL_CONTAINER_PREFIX:?FLOCI_AZ_SQL_CONTAINER_PREFIX is required}"
                  docker logs "$sql_container_prefix-sql-$sql_server" "$@"
                  ;;
                sql-port)
                  sql_server="''${FLOCI_SQL_SERVER:?FLOCI_SQL_SERVER is required for sql-port}"
                  sql_container_prefix="''${FLOCI_AZ_SQL_CONTAINER_PREFIX:?FLOCI_AZ_SQL_CONTAINER_PREFIX is required}"
                  child="$sql_container_prefix-sql-$sql_server"
                  published="$(docker port "$child" 1433/tcp | head -n 1)"
                  port="''${published##*:}"
                  [[ "$port" =~ ^[0-9]+$ ]] || {
                    echo "Could not resolve the managed SQL host port for $child." >&2
                    exit 1
                  }
                  printf '%s\n' "$port"
                  ;;
                sql-exec)
                  sql_server="''${FLOCI_SQL_SERVER:?FLOCI_SQL_SERVER is required for sql-exec}"
                  sql_container_prefix="''${FLOCI_AZ_SQL_CONTAINER_PREFIX:?FLOCI_AZ_SQL_CONTAINER_PREFIX is required}"
                  child="$sql_container_prefix-sql-$sql_server"
                  (( $# > 0 )) || {
                    echo "sql-exec requires a command." >&2
                    exit 2
                  }
                  if [[ -n "''${FLOCI_SQL_PASSWORD:-}" ]]; then
                    exec docker exec -e "SQLCMDPASSWORD=$FLOCI_SQL_PASSWORD" "$child" "$@"
                  fi
                  exec docker exec "$child" "$@"
                  ;;
                status|wait|doctor|version|services|env)
                  exec floci-az "$command_name" --endpoint "$endpoint" --container "$container" "$@"
                  ;;
                image)
                  exec floci-az image
                  ;;
                *)
                  echo "Usage: floci-az-managed {start|stop|logs|sql-logs|sql-port|sql-exec|status|wait|doctor|version|services|env|image}" >&2
                  exit 2
                  ;;
              esac
            '';
          };
        in
        {
          floci = floci.floci;
          floci-az = flociAz;
          floci-az-managed = flociAzManaged;
          default = flociAzManaged;
        }
      );

      apps = forAllSystems (system: {
        floci-az = {
          type = "app";
          program = "${self.packages.${system}.floci-az-managed}/bin/floci-az-managed";
          meta.description = "Pinned, managed-data-plane Floci AZ launcher";
        };
        default = self.apps.${system}.floci-az;
      });

      devShells = forAllSystems (
        system:
        let
          pkgs = pkgsFor system;
          terraform = pkgs.stdenvNoCC.mkDerivation {
            pname = "terraform";
            version = terraformVersion;
            src = pkgs.fetchurl {
              url = "https://releases.hashicorp.com/terraform/${terraformVersion}/${terraformAssets.${system}.file}";
              hash = terraformAssets.${system}.hash;
            };
            nativeBuildInputs = [ pkgs.unzip ];
            unpackPhase = ''
              mkdir -p source
              unzip "$src" -d source
            '';
            sourceRoot = "source";
            installPhase = ''
              install -Dm755 terraform $out/bin/terraform
            '';
          };
          tools =
            with pkgs;
            [
              nodejs_22
              jq
              curl
              openssl
              git
              docker
              bash
              nixfmt-rfc-style
              actionlint
            ]
            ++ [ terraform ];
        in
        {
          default = pkgs.mkShellNoCC {
            packages = tools;
          };
          ci = pkgs.mkShellNoCC {
            packages = tools;
          };
        }
      );

      checks = forAllSystems (
        system:
        let
          pkgs = pkgsFor system;
          launcher = self.packages.${system}.floci-az-managed;
        in
        {
          launcher-layout = pkgs.runCommand "floci-az-managed-layout" { } ''
            test -x ${launcher}/bin/floci-az-managed
            touch "$out"
          '';
        }
      );

      formatter = forAllSystems (system: (pkgsFor system).nixfmt-rfc-style);
    };
}
