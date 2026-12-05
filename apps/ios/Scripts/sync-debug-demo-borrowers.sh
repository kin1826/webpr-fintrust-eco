#!/bin/sh
set -euo pipefail

OUTPUT_FILE="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/LocalDemoBorrowers.debug.json"

# Never include local demo borrower credentials in Release or non-Debug builds.
if [ "${CONFIGURATION:-Release}" != "Debug" ]; then
  if [ -e "${OUTPUT_FILE}" ]; then
    rm -f "${OUTPUT_FILE}"
  fi
  exit 0
fi

# Allow explicitly disabling local demo config for testing the missing-config UI state.
if [ "${FINTRUST_DISABLE_DEBUG_DEMO_CONFIG:-0}" = "1" ]; then
  rm -f "${OUTPUT_FILE}"
  exit 0
fi

mkdir -p "$(dirname "${OUTPUT_FILE}")"

LOCAL_JSON="${SRCROOT}/LocalConfig/demo-borrowers.local.json"
if [ -f "${LOCAL_JSON}" ]; then
  cp "${LOCAL_JSON}" "${OUTPUT_FILE}"
  exit 0
fi

ACCOUNTS_MD=""
for CANDIDATE in \
  "${FINTRUST_DEMO_ACCOUNTS_PATH:-}" \
  "${SRCROOT}/../../../fintrust-pr/docs/private/demo-accounts.md" \
  "${SRCROOT}/../../docs/private/demo-accounts.md"
do
  if [ -n "${CANDIDATE}" ] && [ -f "${CANDIDATE}" ]; then
    ACCOUNTS_MD="${CANDIDATE}"
    break
  fi
done

if [ -z "${ACCOUNTS_MD}" ]; then
  rm -f "${OUTPUT_FILE}"
  exit 0
fi

/usr/bin/python3 - "${ACCOUNTS_MD}" "${OUTPUT_FILE}" <<'PY'
import json
import sys

src_path, dst_path = sys.argv[1], sys.argv[2]

metadata = {
    "user-borrower-1": ("Minh Anh Demo", "Borrower demo đã provision (tài khoản 1). Bấm để điền Gmail & mật khẩu."),
    "user-borrower-2": ("Khánh Linh Demo", "Borrower demo đã provision (tài khoản 2). Bấm để điền Gmail & mật khẩu."),
    "user-borrower-missing": ("Borrower thiếu dữ liệu Demo", "Borrower demo đã provision (thiếu dữ liệu). Bấm để điền Gmail & mật khẩu."),
}
order = ["user-borrower-1", "user-borrower-2", "user-borrower-missing"]
found = {}

with open(src_path, "r", encoding="utf-8") as handle:
    for raw_line in handle:
        line = raw_line.strip()
        if not line.startswith("|"):
            continue
        cols = [col.strip() for col in line.split("|")]
        if len(cols) < 6:
            continue
        key = cols[1].strip("` ")
        email = cols[3].strip("` ").lower()
        password = cols[4].strip("` ")
        if key in metadata and email.endswith("@gmail.com") and len(password) >= 12:
            display_name, note = metadata[key]
            found[key] = {
                "id": key,
                "displayName": display_name,
                "email": email,
                "password": password,
                "personaNote": note,
            }

items = [found[key] for key in order if key in found]
if not items:
    import os
    if os.path.exists(dst_path):
        os.remove(dst_path)
    sys.exit(0)

with open(dst_path, "w", encoding="utf-8") as out:
    json.dump(items, out, ensure_ascii=False)
PY
