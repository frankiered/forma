import SwiftUI

struct ShareView: View {
    let model: ShareModel

    private let paper = Color(red: 247 / 255, green: 242 / 255, blue: 232 / 255)
    private let ink = Color(red: 27 / 255, green: 36 / 255, blue: 56 / 255)
    private let softInk = Color(red: 86 / 255, green: 92 / 255, blue: 108 / 255)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Text(AppInfo.name).font(.headline)
                    Spacer()
                    Button("Close") { model.close() }
                        .frame(minWidth: 44, minHeight: 44)
                }
                content
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(ink)
        .tint(ink)
        .background(paper.ignoresSafeArea())
    }

    @ViewBuilder private var content: some View {
        switch model.step {
        case .reading:
            ProgressView("Reading the page")
        case .ready(let page):
            title("Send this page to \(AppInfo.name)?")
            if !page.title.isEmpty { Text(page.title) }
            Text(page.url).font(.footnote).foregroundStyle(softInk).lineLimit(3)
            Text(explanation(page)).font(.footnote).foregroundStyle(softInk)
            Button { model.handOver(page) } label: {
                Text("Open in \(AppInfo.name)")
                    .font(.body.weight(.medium))
                    .foregroundStyle(paper)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(ink)
                    .clipShape(RoundedRectangle(cornerRadius: 2))
            }
            .accessibilityIdentifier("share.open")
        case .nothing:
            title("There is no link here.")
            Text("Open the product in Safari or the shop's app, then share it from there.")
        case .openYourself:
            title("Now open \(AppInfo.name).")
            Text("The page is on your clipboard for ten minutes. On the Search screen, tap Paste.")
        }
    }

    private func title(_ text: String) -> some View {
        Text(text)
            .font(.custom("BodoniSvtyTwoITCTT-Book", size: 30, relativeTo: .title))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    private func explanation(_ page: SharedPage) -> String {
        if page.html == nil { return "Only the link is handed over." }
        if AppInfo.appGroup != nil { return "\(AppInfo.name) gets the link and the text of the page. You confirm once more before it is read." }
        return "The link and the text of the page go onto your clipboard, replacing what is there now. You confirm once more before the page is read."
    }
}
