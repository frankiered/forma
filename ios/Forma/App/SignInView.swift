import SwiftUI

/// Name, one line, email, then six digits.
struct SignInView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var email = ""
    @State private var code = ""
    @State private var isCodeSent = false
    @FocusState private var isCodeFocused: Bool

    var body: some View {
        Page {
            VStack(alignment: .leading, spacing: 8) {
                Text(AppInfo.name)
                    .font(.bodoni(56, .largeTitle))
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("signin.name")
                Text(AppInfo.line).font(.body).foregroundStyle(.softInk)
            }
            .padding(.top, 72)
            if let farewell = model.farewell { Notice(farewell) }
            if model.inbox.waiting != nil {
                Notice("The link you shared is kept.", detail: "It opens after you sign in.")
            }
            if isCodeSent { codeStep } else { emailStep }
        }
    }

    @ViewBuilder private var emailStep: some View {
        Labeled(label: "Email", help: "Only invited addresses get a code.") {
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.send)
                .onSubmit { sendCode() }
                .fieldLook()
                .accessibilityIdentifier("signin.email")
        }
        Problem(runner.problem)
        Button(runner.isBusy ? "Sending" : "Email me a code") { sendCode() }
            .buttonStyle(.inkButton)
            .disabled(runner.isBusy || !email.contains("@"))
            .accessibilityIdentifier("signin.send")
    }

    @ViewBuilder private var codeStep: some View {
        Labeled(label: "Six-digit code", help: "If \(email) is invited, a code is on its way. It can take a minute.") {
            TextField("Six-digit code", text: $code)
                .textContentType(.oneTimeCode)
                .keyboardType(.numberPad)
                .font(.title2.monospacedDigit())
                .focused($isCodeFocused)
                .fieldLook()
                .accessibilityIdentifier("signin.code")
                .onChange(of: code) { _, typed in
                    let digits = String(typed.filter { $0.isASCII && $0.isNumber }.prefix(6))
                    if digits != typed { code = digits } else if digits.count == 6 { signIn() }
                }
        }
        .onAppear { isCodeFocused = true }
        // Right below the field, because the keyboard covers the lower half of the screen.
        Problem(runner.problem)
        Button(runner.isBusy ? "Signing in" : "Sign in") { signIn() }
            .buttonStyle(.inkButton)
            .disabled(runner.isBusy || code.count != 6)
        Wrap(spacing: 24) {
            Button("Send a new code") { sendCode() }.buttonStyle(.quietButton)
            Button("Use another address") {
                isCodeSent = false
                code = ""
                runner.problem = nil
            }
            .buttonStyle(.quietButton)
        }
        .disabled(runner.isBusy)
    }

    private var address: String { email.trimmingCharacters(in: .whitespaces).lowercased() }

    private func sendCode() {
        Task {
            let isSent = await runner.run { try await model.sendCode(to: address) }
            if isSent {
                code = ""
                isCodeSent = true
            }
        }
    }

    private func signIn() {
        guard code.count == 6, !runner.isBusy else { return }
        Task {
            let isIn = await runner.run { try await model.signIn(email: address, code: code) }
            if !isIn { code = "" }
        }
    }
}
