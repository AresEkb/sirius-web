#!/bin/bash

set -Eeuo pipefail

# Use Java 21 by default; allow a different supported JDK through JAVA_HOME.
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}"

npm ci
npm run build

rm -R packages/sirius-web/backend/sirius-web-frontend/src/main/resources/static
mkdir -p packages/sirius-web/backend/sirius-web-frontend/src/main/resources/static
cp -R packages/sirius-web/frontend/sirius-web/dist/* packages/sirius-web/backend/sirius-web-frontend/src/main/resources/static

USERNAME=$GITHUB_USERNAME PASSWORD=$GITHUB_TOKEN ./mvnw clean verify -f packages/pom.xml -s settings.xml -DskipTests -Dcheckstyle.skip -Dcyclonedx.skip

"$JAVA_HOME/bin/java" -jar packages/sirius-web/backend/sirius-web/target/sirius-web-*.jar --spring.profiles.active=dev
