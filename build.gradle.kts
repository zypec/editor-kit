plugins {
    `java-library`
    `maven-publish`
}

group = "dev.zypec"
version = "1.1.0"
description = "The shared web editor of zypec's plugins: relay, tunnel and the plugin's end of it"

/**
 * The oldest Java any plugin using the kit runs on: Particles+ starts on Minecraft 1.16, which
 * runs on Java 16.
 */
val javaRelease = 16

java {
    withSourcesJar()
}

repositories {
    mavenCentral()
}

dependencies {
    // Every server since 1.16 carries Gson; 2.8.0 is the oldest of them, so nothing newer is used.
    compileOnly("com.google.code.gson:gson:2.8.0")

    testImplementation("com.google.code.gson:gson:2.8.0")
    testImplementation(platform("org.junit:junit-bom:5.11.4"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release = javaRelease
}

/**
 * The page's tunnel and the relay travel in the jar beside the class that speaks to them, so a
 * product takes all three from one version and they never disagree.
 */
tasks.processResources {
    from("web") {
        into("editorkit/web")
        exclude("test/**")
    }
    from("relay/worker.js") {
        into("editorkit/relay")
    }
}

tasks.test {
    useJUnitPlatform()
}

publishing {
    publications {
        create<MavenPublication>("kit") {
            artifactId = "editor-kit"
            from(components["java"])
            pom {
                name = "editor-kit"
                description = project.description
                url = "https://github.com/zypec/editor-kit"
                licenses {
                    license {
                        name = "MIT"
                        url = "https://opensource.org/license/mit"
                    }
                }
            }
        }
    }
    repositories {
        maven {
            name = "site"
            url = uri(layout.buildDirectory.dir("maven"))
        }
    }
}

/**
 * The repository as GitHub Pages serves it at https://zypec.github.io/maven: the published files
 * copied into the sibling checkout of zypec.github.io, where pushing that repository publishes them.
 */
tasks.register<Copy>("publishToSite") {
    group = "publishing"
    description = "Publishes the jar into ../zypec.github.io/maven."
    dependsOn("publishKitPublicationToSiteRepository")
    from(layout.buildDirectory.dir("maven"))
    into(rootProject.file("../zypec.github.io/maven"))
}
