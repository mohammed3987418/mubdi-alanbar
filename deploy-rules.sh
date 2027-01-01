#!/usr/bin/env bash
# ينشر firestore.rules من Google Cloud Shell بحساب مالك المشروع، ثم يتأكد أن المنشور مطابق.
main() {
set -euo pipefail
PROJECT=anbar-mubd3
REPO=mohammed3987418/mubdi-alanbar
# رابط مثبت على آخر نسخة، لأن رابط main يبقى قديمًا عدة دقائق بعد كل تحديث
SHA=$(git ls-remote "https://github.com/$REPO" refs/heads/main | cut -f1)
[ ${#SHA} = 40 ] || { echo "FAILED: cannot read the latest version from GitHub"; exit 1; }
RAW=https://raw.githubusercontent.com/$REPO/$SHA/firestore.rules
API=${API:-https://firebaserules.googleapis.com/v1}
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$RAW" -o "$T/rules"
TOKEN=$(gcloud auth print-access-token)
call() { # الطريقة، المسار، ملف الطلب إن وجد
  local code
  code=$(curl -sS -o "$T/out" -w '%{http_code}' -X "$1" "$API/projects/$PROJECT/$2" -H "Authorization: Bearer $TOKEN" \
    -H "x-goog-user-project: $PROJECT" -H 'Content-Type: application/json' ${3:+--data-binary "@$3"})
  if [ "$code" != 200 ]; then echo "FAILED ($1 $2, HTTP $code):"; cat "$T/out"; exit 1; fi
}
field() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$T/out" "$1"; }
python3 -c 'import json,sys; json.dump({"source":{"files":[{"name":"firestore.rules","content":open(sys.argv[1],encoding="utf-8").read()}]}},open(sys.argv[2],"w"))' "$T/rules" "$T/body"
call POST rulesets "$T/body"
NAME=$(field name)
printf '{"release":{"name":"projects/%s/releases/cloud.firestore","rulesetName":"%s"}}' "$PROJECT" "$NAME" > "$T/body"
call PATCH releases/cloud.firestore "$T/body"
call GET releases/cloud.firestore
LIVE=$(field rulesetName)
call GET "rulesets/${LIVE##*/}"
python3 -c 'import json,sys; a=json.load(open(sys.argv[1]))["source"]["files"][0]["content"]; b=open(sys.argv[2],encoding="utf-8").read(); sys.exit(a.strip()!=b.strip())' "$T/out" "$T/rules" \
  && echo "DONE: rules version ${SHA:0:7} are live on $PROJECT" || { echo "FAILED: live rules differ"; exit 1; }
}
main
