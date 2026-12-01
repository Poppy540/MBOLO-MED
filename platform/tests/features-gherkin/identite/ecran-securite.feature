# language: fr
# Données FICTIVES uniquement. Plan d'incident (écarts E3 et E4 de l'exercice sur table n°1) : le
# responsable sécurité travaille depuis l'espace professionnel, sans ligne de commande. Il voit les
# accès contestés par les patients et les traces d'un compte, jamais le contenu d'un dossier.
@identite @securite @application
Fonctionnalité: Écran « Sécurité » de l'espace professionnel
  Afin d'examiner un accès contesté pendant un incident
  En tant que responsable sécurité
  Je veux voir les contestations et les traces du compte en cause dans l'espace professionnel.

  Scénario: Le responsable sécurité passe d'un accès contesté aux traces du compte
    Étant donné que "medecin-fictif-01" est connecté
    Et que "patient-fictif-01" est connecté
    Quand "medecin-fictif-01" demande l'accès au dossier "pat-fictif-001" en urgence avec le motif "Accès vu à l'écran sécurité, exercice [FICTIF]"
    Et que "patient-fictif-01" conteste l'accès en urgence justifié par "Accès vu à l'écran sécurité, exercice [FICTIF]"
    Et que "securite-fictif-01" ouvre l’écran sécurité de l’espace professionnel
    Alors l’écran sécurité montre la contestation de cet accès, avec le compte de "medecin-fictif-01"
    Et l’écran de l’"espace professionnel" respecte les règles d’accessibilité
    Quand le responsable sécurité affiche les traces du compte de cet accès
    Alors l’écran sécurité indique que le dossier "pat-fictif-001" a été obtenu par ce compte
    Et l’écran de l’"espace professionnel" respecte les règles d’accessibilité
